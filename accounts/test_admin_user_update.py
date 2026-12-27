from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from audit.models import AuditLog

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


class AdminUserUpdateTests(APITestCase):
    def setUp(self):
        self.admin = make_user("boss", role="ADMIN")
        self.target = make_user("ali")
        self.url = reverse("admin-user-detail", args=[self.target.pk])
        use_token(self.client, token_for(self.admin))

    def patch(self, data, url=None):
        return self.client.patch(url or self.url, data, format="json")

    def test_admin_can_change_role(self):
        res = self.patch({"role": "LIBRARIAN"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["role"], "LIBRARIAN")
        self.target.refresh_from_db()
        self.assertEqual(self.target.role, "LIBRARIAN")

    def test_admin_can_change_account_status(self):
        res = self.patch({"account_status": "blocked"})
        self.assertEqual(res.status_code, 200)
        self.target.refresh_from_db()
        self.assertEqual(self.target.account_status, "blocked")

    def test_audit_records_only_actual_changes_without_request_data(self):
        data = {"role": "LIBRARIAN", "account_status": "blocked", "password": PASSWORD}
        self.assertEqual(self.patch(data).status_code, 200)
        self.assertEqual(self.patch(data).status_code, 200)
        self.assertEqual(self.patch({"role": "invalid"}).status_code, 400)
        logs = AuditLog.objects.filter(actor=self.admin, target_id=self.target.pk)
        self.assertCountEqual(logs.values_list("action_type", flat=True),
                              ["user.role.change", "user.account_status.change"])
        self.assertNotIn(PASSWORD, str(list(logs.values())))

    def test_invalid_role_returns_errors_key(self):
        res = self.patch({"role": "KING"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "validation_error")
        self.assertIn("role", res.data["errors"])

    def test_guest_role_cannot_be_assigned(self):
        res = self.patch({"role": "GUEST"})
        self.assertEqual(res.status_code, 400)
        self.target.refresh_from_db()
        self.assertEqual(self.target.role, "MEMBER")

    def test_admin_cannot_modify_self(self):
        url = reverse("admin-user-detail", args=[self.admin.pk])
        res = self.patch({"role": "MEMBER"}, url=url)
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "cannot_modify_self")
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.role, "ADMIN")

    def test_empty_body_returns_400(self):
        res = self.patch({})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "empty_update")

    def test_unknown_user_returns_404(self):
        url = reverse("admin-user-detail", args=[999999])
        res = self.patch({"role": "MEMBER"}, url=url)
        self.assertEqual(res.status_code, 404)

    def test_other_fields_cannot_be_changed(self):
        res = self.patch(
            {"role": "LIBRARIAN", "is_superuser": True, "is_staff": True,
             "username": "hacked", "password": "x"}
        )
        self.assertEqual(res.status_code, 200)
        self.target.refresh_from_db()
        self.assertFalse(self.target.is_superuser)
        self.assertFalse(self.target.is_staff)
        self.assertEqual(self.target.username, "ali")
        self.assertTrue(self.target.check_password(PASSWORD))

    def test_block_takes_effect_on_next_request(self):
        target_token = token_for(self.target)
        use_token(self.client, target_token)
        self.assertEqual(self.client.get(reverse("auth-me")).status_code, 200)
        use_token(self.client, token_for(self.admin))
        self.patch({"account_status": "blocked"})
        use_token(self.client, target_token)
        self.assertEqual(self.client.get(reverse("auth-me")).status_code, 403)