from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

User = get_user_model()
PASSWORD = "Zq7!rT4mWx"


def make_user(username, role="MEMBER", account_status="active"):
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password=PASSWORD,
        role=role,
        account_status=account_status,
    )


def login_as(client, user):
    token = str(RefreshToken.for_user(user).access_token)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")


class AdminUserListTests(APITestCase):
    def setUp(self):
        self.url = reverse("admin-user-list")
        self.admin = make_user("boss", role="ADMIN")
        login_as(self.client, self.admin)

    def test_admin_can_list_users(self):
        make_user("ali")
        make_user("sara", role="LIBRARIAN")
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 3)
        usernames = [u["username"] for u in res.data["results"]]
        self.assertEqual(usernames, ["boss", "ali", "sara"])

    def test_sensitive_fields_are_never_returned(self):
        res = self.client.get(self.url)
        user_data = res.data["results"][0]
        for field in ("password", "is_staff", "is_superuser"):
            self.assertNotIn(field, user_data)

    def test_filter_by_role(self):
        make_user("ali")
        make_user("lib1", role="LIBRARIAN")
        res = self.client.get(self.url, {"role": "LIBRARIAN"})
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["username"], "lib1")

    def test_filter_by_account_status(self):
        make_user("ali")
        make_user("bad", account_status="blocked")
        res = self.client.get(self.url, {"account_status": "blocked"})
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["username"], "bad")

    def test_search_by_username_or_email(self):
        make_user("ali")
        make_user("sara")
        res = self.client.get(self.url, {"search": "sar"})
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["username"], "sara")

    def test_invalid_filter_value_returns_400(self):
        res = self.client.get(self.url, {"role": "KING"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "invalid_filter")

    def test_pagination(self):
        for i in range(5):
            make_user(f"user{i}")
        res = self.client.get(self.url, {"page_size": 2})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 6)
        self.assertEqual(len(res.data["results"]), 2)
        self.assertIsNotNone(res.data["next"])