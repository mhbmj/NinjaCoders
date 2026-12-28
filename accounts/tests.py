from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.urls import reverse
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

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


class MeTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-me")
        self.user = create_user("ali")

    def test_me_without_token(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)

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