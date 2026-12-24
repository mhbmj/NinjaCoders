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


def token_for(user):
    return str(RefreshToken.for_user(user).access_token)


def use_token(client, token):
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")


class AdminUserApiUnauthorizedTests(APITestCase):
    def setUp(self):
        self.admin = make_user("boss", role="ADMIN")
        self.target = make_user("target")
        self.list_url = reverse("admin-user-list")
        self.detail_url = reverse("admin-user-detail", args=[self.target.pk])

    def patch_role(self, role="ADMIN"):
        return self.client.patch(self.detail_url, {"role": role}, format="json")

    def assert_target_unchanged(self):
        self.target.refresh_from_db()
        self.assertEqual(self.target.role, "MEMBER")
        self.assertEqual(self.target.account_status, "active")

    def test_control_admin_has_access(self):
        use_token(self.client, token_for(self.admin))
        self.assertEqual(self.client.get(self.list_url).status_code, 200)
        self.assertEqual(self.patch_role("LIBRARIAN").status_code, 200)

    def test_anonymous_gets_401(self):
        self.assertEqual(self.client.get(self.list_url).status_code, 401)
        self.assertEqual(self.patch_role().status_code, 401)
        self.assert_target_unchanged()

    def test_invalid_token_gets_401(self):
        use_token(self.client, "invalid.token.value")
        self.assertEqual(self.client.get(self.list_url).status_code, 401)
        self.assertEqual(self.patch_role().status_code, 401)
        self.assert_target_unchanged()

    def test_non_admin_roles_get_403(self):
        for role in ("MEMBER", "RESEARCHER", "LIBRARIAN"):
            with self.subTest(role=role):
                user = make_user(f"user_{role.lower()}", role=role)
                use_token(self.client, token_for(user))
                self.assertEqual(self.client.get(self.list_url).status_code, 403)
                self.assertEqual(self.patch_role().status_code, 403)
        self.assert_target_unchanged()

    def test_member_cannot_promote_self(self):
        member = make_user("sneaky")
        use_token(self.client, token_for(member))
        url = reverse("admin-user-detail", args=[member.pk])
        res = self.client.patch(url, {"role": "ADMIN"}, format="json")
        self.assertEqual(res.status_code, 403)
        member.refresh_from_db()
        self.assertEqual(member.role, "MEMBER")

    def test_blocked_admin_gets_403(self):
        blocked = make_user("blocked_admin", role="ADMIN", account_status="blocked")
        use_token(self.client, token_for(blocked))
        self.assertEqual(self.client.get(self.list_url).status_code, 403)
        self.assertEqual(self.patch_role().status_code, 403)
        self.assert_target_unchanged()

    def test_inactive_admin_gets_403(self):
        inactive = make_user("inactive_admin", role="ADMIN", account_status="inactive")
        use_token(self.client, token_for(inactive))
        self.assertEqual(self.client.get(self.list_url).status_code, 403)
        self.assertEqual(self.patch_role().status_code, 403)

    def test_demoted_admin_loses_access_with_old_token(self):
        second_admin = make_user("boss2", role="ADMIN")
        old_token = token_for(self.admin)
        use_token(self.client, old_token)
        self.assertEqual(self.client.get(self.list_url).status_code, 200)

        use_token(self.client, token_for(second_admin))
        url = reverse("admin-user-detail", args=[self.admin.pk])
        res = self.client.patch(url, {"role": "MEMBER"}, format="json")
        self.assertEqual(res.status_code, 200)

        use_token(self.client, old_token)
        self.assertEqual(self.client.get(self.list_url).status_code, 403)

    def test_error_response_does_not_leak_user_data(self):
        member = make_user("someone")
        use_token(self.client, token_for(member))
        res = self.client.get(self.list_url)
        self.assertEqual(res.status_code, 403)
        self.assertIn("detail", res.data)
        self.assertNotIn("results", res.data)
        self.assertNotIn("count", res.data)