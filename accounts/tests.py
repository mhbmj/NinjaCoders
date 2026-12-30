from base64 import b64decode
from io import BytesIO
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from .models import ProfileAvatar
from .permissions import IsAdminUser, IsLibrarian, IsResearcher

User = get_user_model()
PASSWORD = "Zq7!rT4mWx"


def create_user(username="ali", role=User.Role.MEMBER,
                account_status="active"):
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password=PASSWORD,
        role=role,
        account_status=account_status,
    )


class RegisterTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-register")
        self.data = {
            "username": "sara",
            "email": "sara@example.com",
            "password": PASSWORD,
            "first_name": "Sara",
            "last_name": "Ahmadi",
            "phone_number": "",
        }

    def test_register_success(self):
        res = self.client.post(self.url, self.data, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["role"], "MEMBER")
        self.assertNotIn("password", res.data)
        user = User.objects.get(username="sara")
        self.assertNotEqual(user.password, PASSWORD)
        self.assertTrue(user.check_password(PASSWORD))

    def test_register_ignores_role_field(self):
        self.data["role"] = "ADMIN"
        self.client.post(self.url, self.data, format="json")
        self.assertEqual(User.objects.get(username="sara").role, "MEMBER")

    def test_register_duplicate_email(self):
        create_user("ali")
        self.data["email"] = "ali@example.com"
        res = self.client.post(self.url, self.data, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("email", res.data)

    def test_register_requires_letters_and_decimal_digits(self):
        for value in ("OrdinaryLettersAlone", "123456789!", "abc1234", " Letter5678", "a1" * 65):
            with self.subTest(length=len(value)):
                res = self.client.post(self.url, {**self.data, "password": value}, format="json")
                self.assertEqual(res.status_code, 400)
                self.assertIn("password", res.data)
                self.assertFalse(User.objects.filter(username="sara").exists())

    def test_register_accepts_persian_letters_and_digits(self):
        value = "درختان۷۸"
        res = self.client.post(self.url, {**self.data, "password": value}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertTrue(User.objects.get(username="sara").check_password(value))

    def test_register_weak_password(self):
        self.data["password"] = "12345678"
        res = self.client.post(self.url, self.data, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("password", res.data)


class LoginTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-login")
        self.user = create_user("ali")

    def test_login_success(self):
        res = self.client.post(
            self.url, {"username": "ali", "password": PASSWORD}, format="json")
        self.assertEqual(res.status_code, 200)
        for key in ("access", "refresh", "user"):
            self.assertIn(key, res.data)
        self.assertEqual(AccessToken(res.data["access"])["role"], "MEMBER")

    def test_login_with_mixed_case_username_or_email(self):
        for identifier in ("ALI", self.user.email.upper()):
            with self.subTest(identifier=identifier):
                response = self.client.post(
                    self.url,
                    {"username": identifier, "password": PASSWORD},
                    format="json",
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["user"]["id"], self.user.id)

    def test_login_wrong_password(self):
        res = self.client.post(
            self.url, {"username": "ali", "password": "wrong-pass-1"},
            format="json")
        self.assertEqual(res.status_code, 401)

    def test_login_blocked_account(self):
        create_user("blocked_user", account_status="blocked")
        res = self.client.post(
            self.url, {"username": "blocked_user", "password": PASSWORD},
            format="json")
        self.assertEqual(res.status_code, 403)


class AvatarTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-me")
        self.user = create_user()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.user)}")

    def image(self, fmt="PNG", color="red", size=(400, 350)):
        file = BytesIO()
        metadata = Image.Exif()
        metadata[315] = "private author"
        Image.new("RGB", size, color).save(file, fmt, exif=metadata)
        return SimpleUploadedFile("photo." + fmt.lower(), file.getvalue(), "image/" + fmt.lower())

    def upload(self, file, **fields):
        return self.client.patch(self.url, {"avatar": file, **fields}, format="multipart")

    def test_create_replace_reload_and_remove(self):
        self.assertIsNone(self.client.get(self.url).data["avatar"])
        for fmt, color in (("PNG", "red"), ("JPEG", "green"), ("WEBP", "blue")):
            response = self.upload(self.image(fmt, color))
            self.assertEqual(response.status_code, 200)
            url = response.data["avatar"]
            self.assertTrue(url.startswith("data:image/jpeg;base64,"))
            self.assertEqual(self.client.get(self.url).data["avatar"], url)
            self.assertEqual(ProfileAvatar.objects.count(), 1)
            with Image.open(BytesIO(b64decode(url.split(",")[1]))) as image:
                self.assertEqual((image.format, image.size), ("JPEG", (320, 320)))
                self.assertFalse(image.getexif())
                pixel = image.getpixel((0, 0))
                self.assertEqual(pixel.index(max(pixel)), ("red", "green", "blue").index(color))
        for _ in range(2):
            response = self.client.patch(self.url, {"avatar": None}, format="json")
            self.assertIsNone(response.data["avatar"])
            self.assertFalse(ProfileAvatar.objects.exists())

    def test_invalid_images_do_not_replace_avatar_or_modify_profile(self):
        previous = self.upload(self.image()).data["avatar"]
        for file in (
            SimpleUploadedFile("fake.png", b"not an image", "image/png"),
            SimpleUploadedFile("empty.jpg", b"", "image/jpeg"),
            SimpleUploadedFile("large.jpg", b"x" * (5 * 1024 * 1024 + 1), "image/jpeg"),
            self.image("GIF"), self.image(size=(4001, 4000)),
        ):
            result = self.upload(file, first_name="changed")
            self.assertEqual(result.status_code, 400)
            self.assertIn("avatar", result.data)
        current = self.client.get(self.url).data
        self.assertEqual(current["avatar"], previous)
        self.assertEqual(current["first_name"], "")

    def test_avatar_is_private_and_bound_to_authenticated_account(self):
        self.upload(self.image())
        other = create_user("other")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(other)}")
        self.assertIsNone(self.client.get(self.url).data["avatar"])
        self.assertEqual(self.upload(self.image(), id=self.user.pk).status_code, 400)
        self.client.patch(self.url, {"avatar": None}, format="json")
        self.client.credentials()
        self.assertEqual(self.upload(self.image()).status_code, 401)
        self.assertTrue(ProfileAvatar.objects.filter(user=self.user).exists())
        self.user.delete()
        self.assertFalse(ProfileAvatar.objects.exists())


class MeTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-me")
        self.user = create_user("ali")

    def test_me_without_token(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_patch_updates_only_the_current_profile(self):
        other = create_user("other")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.user)}")
        data = {"first_name": "  سارا ", "last_name": "کریمی", "phone_number": "۰۹۱۲٣۴۵۶۷۸۹"}
        response = self.client.patch(self.url, data, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.data["first_name"], "سارا")
        self.assertEqual(response.data["phone_number"], "09123456789")
        self.assertNotIn("password", response.data)
        self.assertEqual(self.client.get(self.url).data, response.data)
        self.client.patch(self.url, {"phone_number": ""}, format="json")
        self.user.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(self.user.phone_number, "")
        self.assertEqual(self.user.last_name, "کریمی")
        self.assertEqual(other.first_name, "")

    def test_patch_rejects_protected_fields_and_invalid_input_without_partial_writes(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.user)}")
        for field, value in (
            ("id", 100), ("username", "other"), ("role", "ADMIN"), ("account_status", "blocked"),
            ("is_superuser", True), ("password", "new"), ("email", "new@example.com"),
            ("phone_number", "1234"), ("last_name", "a" * 151),
        ):
            with self.subTest(field=field):
                result = self.client.patch(self.url, {"first_name": "changed", field: value}, format="json")
                self.assertEqual(result.status_code, 400)
                self.assertIn(field, result.data)
        self.assertEqual(self.client.patch(self.url, {}, format="json").status_code, 400)
        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, "")
        self.assertEqual(self.user.role, User.Role.MEMBER)

    def test_patch_requires_an_active_session(self):
        data = {"last_name": "کریمی"}
        self.assertEqual(self.client.patch(self.url, data, format="json").status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.user)}")
        for status in ("blocked", "inactive"):
            self.user.account_status = status
            self.user.save(update_fields=["account_status"])
            self.assertEqual(self.client.patch(self.url, data, format="json").status_code, 403)
        self.user.refresh_from_db()
        self.assertEqual(self.user.last_name, "")

    def test_me_with_valid_token(self):
        token = str(RefreshToken.for_user(self.user).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["username"], "ali")

    def test_me_with_invalid_token(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer invalid.token.value")
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_me_blocked_user_with_valid_token(self):
        token = str(RefreshToken.for_user(self.user).access_token)
        self.user.account_status = "blocked"
        self.user.save()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(self.client.get(self.url).status_code, 403)


class LogoutAndRefreshTests(APITestCase):
    def setUp(self):
        create_user("ali")
        res = self.client.post(
            reverse("auth-login"),
            {"username": "ali", "password": PASSWORD}, format="json")
        self.access = res.data["access"]
        self.refresh = res.data["refresh"]

    def test_refresh_returns_new_access_token(self):
        res = self.client.post(
            reverse("auth-token-refresh"), {"refresh": self.refresh},
            format="json")
        self.assertEqual(res.status_code, 200)
        self.assertIn("access", res.data)

    def test_logout_blacklists_refresh_token(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.access}")
        res = self.client.post(
            reverse("auth-logout"), {"refresh": self.refresh}, format="json")
        self.assertEqual(res.status_code, 200)
        self.client.credentials()
        res = self.client.post(
            reverse("auth-token-refresh"), {"refresh": self.refresh},
            format="json")
        self.assertEqual(res.status_code, 401)


class PermissionTests(APITestCase):
    def allowed(self, perm_class, role):
        request = SimpleNamespace(user=User(username="x", role=role))
        return perm_class().has_permission(request, None)

    def test_is_admin_user(self):
        self.assertTrue(self.allowed(IsAdminUser, "ADMIN"))
        self.assertFalse(self.allowed(IsAdminUser, "LIBRARIAN"))
        self.assertFalse(self.allowed(IsAdminUser, "MEMBER"))

    def test_is_librarian(self):
        self.assertTrue(self.allowed(IsLibrarian, "LIBRARIAN"))
        self.assertTrue(self.allowed(IsLibrarian, "ADMIN"))
        self.assertFalse(self.allowed(IsLibrarian, "MEMBER"))

    def test_is_researcher(self):
        self.assertTrue(self.allowed(IsResearcher, "RESEARCHER"))
        self.assertFalse(self.allowed(IsResearcher, "MEMBER"))

    def test_anonymous_user_denied(self):
        request = SimpleNamespace(user=AnonymousUser())
        for perm in (IsAdminUser, IsLibrarian, IsResearcher):
            self.assertFalse(perm().has_permission(request, None))


class InactiveAccountTests(APITestCase):
    def test_login_inactive_account(self):
        create_user("sleepy", account_status="inactive")
        res = self.client.post(
            reverse("auth-login"),
            {"username": "sleepy", "password": PASSWORD}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_me_inactive_account_with_valid_token(self):
        user = create_user("sleepy2")
        token = str(RefreshToken.for_user(user).access_token)
        user.account_status = "inactive"
        user.save()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        res = self.client.get(reverse("auth-me"))
        self.assertEqual(res.status_code, 403)
