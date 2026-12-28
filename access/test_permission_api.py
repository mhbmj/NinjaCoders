import uuid
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from audit.models import AuditLog
from resources.models import Category, DigitalResource, Publisher

from .models import CustomPermission
from .services import DOWNLOAD, can_access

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


def use_token(client, user):
    token = str(RefreshToken.for_user(user).access_token)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")


class PermissionApiBase(APITestCase):
    def setUp(self):
        self.admin = make_user("boss", role="ADMIN")
        self.member = make_user("ali")
        self.other = make_user("sara")
        self.librarian = make_user("lib", role="LIBRARIAN")
        self.category = Category.objects.create(name="Perm Category", slug="perm-category")
        self.publisher = Publisher.objects.create(name="Perm Publisher")
        self.resource = self.make_resource()
        use_token(self.client, self.admin)

    def make_resource(self, policy="confidential", status="published"):
        return DigitalResource.objects.create(
            title=f"Resource {uuid.uuid4().hex[:6]}",
            publisher=self.publisher,
            category=self.category,
            publication_year=2025,
            language="en",
            file_path="resources/test.pdf",
            file_type="pdf",
            file_size=100,
            file_hash=uuid.uuid4().hex + uuid.uuid4().hex,
            status=status,
            access_policy=policy,
            created_by=self.librarian,
        )

    def grant(self, **overrides):
        payload = {
            "user_id": self.member.pk,
            "resource_id": self.resource.pk,
            "permission_type": "download",
        }
        payload.update(overrides)
        return self.client.post(reverse("admin-permission-create"), payload, format="json")

    def revoke(self, pk, payload=None):
        return self.client.post(
            reverse("admin-permission-revoke", args=[pk]),
            {} if payload is None else payload,
            format="json",
        )

    def assert_nothing_changed(self, permissions=0):
        self.assertEqual(CustomPermission.objects.count(), permissions)
        self.assertEqual(AuditLog.objects.count(), 0)


class GrantPermissionTests(PermissionApiBase):
    def test_admin_grants_user_permission_and_records_audit(self):
        res = self.grant()
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["user"]["id"], self.member.pk)
        self.assertIsNone(res.data["group"])
        self.assertEqual(res.data["resource"]["id"], self.resource.pk)
        self.assertEqual(res.data["permission_type"], "download")
        self.assertEqual(res.data["status"], "active")
        self.assertIsNone(res.data["end_date"])
        self.assertEqual(res.data["granted_by"]["id"], self.admin.pk)

        audit = AuditLog.objects.get(action_type="permission.grant")
        self.assertEqual(audit.actor, self.admin)
        self.assertEqual(audit.target_entity, "custom_permissions")
        self.assertEqual(audit.target_id, res.data["id"])
        self.assertEqual(audit.result, "success")

    def test_grant_to_group_gives_members_of_the_group_access(self):
        group = Group.objects.create(name="readers")
        res = self.grant(user_id=None, group_id=group.pk, permission_type="view_metadata")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["group"]["id"], group.pk)
        self.assertIsNone(res.data["user"])

        detail_url = reverse("resource-detail", kwargs={"pk": self.resource.pk})
        use_token(self.client, self.member)
        self.assertEqual(self.client.get(detail_url).status_code, 404)
        self.member.groups.add(group)
        self.assertEqual(self.client.get(detail_url).status_code, 200)

    def test_exactly_one_subject_is_required(self):
        group = Group.objects.create(name="readers")
        both = self.grant(group_id=group.pk)
        neither = self.grant(user_id=None)
        for res in (both, neither):
            self.assertEqual(res.status_code, 400)
            self.assertEqual(res.data["code"], "validation_error")
            self.assertIn("non_field_errors", res.data["errors"])
        self.assert_nothing_changed()

    def test_invalid_permission_type_is_rejected(self):
        res = self.grant(permission_type="delete")
        self.assertEqual(res.status_code, 400)
        self.assertIn("permission_type", res.data["errors"])
        self.assert_nothing_changed()

    def test_end_date_must_be_after_start_date(self):
        now = timezone.now()
        before = self.grant(start_date=now.isoformat(), end_date=(now - timedelta(days=1)).isoformat())
        same = self.grant(start_date=now.isoformat(), end_date=now.isoformat())
        for res in (before, same):
            self.assertEqual(res.status_code, 400)
            self.assertIn("end_date", res.data["errors"])
        self.assert_nothing_changed()

    def test_non_object_body_is_rejected(self):
        res = self.client.post(reverse("admin-permission-create"), [], format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "validation_error")
        self.assert_nothing_changed()

    def test_unknown_references_return_404(self):
        cases = [
            ({"user_id": 999999}, "user_not_found"),
            ({"user_id": None, "group_id": 999999}, "group_not_found"),
            ({"resource_id": 999999}, "resource_not_found"),
        ]
        for overrides, code in cases:
            with self.subTest(code=code):
                res = self.grant(**overrides)
                self.assertEqual(res.status_code, 404)
                self.assertEqual(res.data["code"], code)
        self.assert_nothing_changed()

    def test_duplicate_active_permission_is_rejected_without_side_effects(self):
        first = self.grant()
        self.assertEqual(first.status_code, 201)
        second = self.grant()
        self.assertEqual(second.status_code, 409)
        self.assertEqual(second.data["code"], "duplicate_permission")
        self.assertEqual(CustomPermission.objects.count(), 1)
        self.assertEqual(AuditLog.objects.count(), 1)

    def test_duplicate_check_ignores_revoked_expired_and_different_targets(self):
        first = self.grant()
        self.revoke(first.data["id"])
        self.assertEqual(self.grant().status_code, 201)

        now = timezone.now()
        CustomPermission.objects.create(
            user=self.other,
            resource=self.resource,
            permission_type="download",
            start_date=now - timedelta(days=2),
            end_date=now - timedelta(days=1),
        )
        self.assertEqual(self.grant(user_id=self.other.pk).status_code, 201)

        self.assertEqual(self.grant(permission_type="online_read").status_code, 201)
        other_resource = self.make_resource()
        self.assertEqual(self.grant(resource_id=other_resource.pk).status_code, 201)
        self.assertEqual(self.grant(user_id=self.librarian.pk).status_code, 201)

    def test_future_permission_is_scheduled_and_not_effective_yet(self):
        start = timezone.now() + timedelta(days=2)
        res = self.grant(start_date=start.isoformat())
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["status"], "scheduled")
        self.assertFalse(can_access(self.member, self.resource, DOWNLOAD))

    def test_audit_failure_rolls_back_the_grant(self):
        self.client.raise_request_exception = False
        with mock.patch("access.admin_views.record_action", side_effect=RuntimeError("boom")):
            res = self.grant()
        self.assertEqual(res.status_code, 500)
        self.assert_nothing_changed()


class PermissionApiAccessTests(PermissionApiBase):
    def test_non_admin_users_cannot_use_the_permission_api(self):
        existing = CustomPermission.objects.create(
            user=self.other, resource=self.resource, permission_type="preview"
        )
        for role in ("MEMBER", "RESEARCHER", "LIBRARIAN"):
            with self.subTest(role=role):
                user = make_user(f"user_{role.lower()}", role=role)
                use_token(self.client, user)
                self.assertEqual(self.grant().status_code, 403)
                self.assertEqual(self.client.get(reverse("admin-permission-list")).status_code, 403)
                self.assertEqual(self.revoke(existing.pk).status_code, 403)
        existing.refresh_from_db()
        self.assertTrue(existing.is_active)
        self.assert_nothing_changed(permissions=1)

    def test_anonymous_and_blocked_admin_are_rejected(self):
        existing = CustomPermission.objects.create(
            user=self.other, resource=self.resource, permission_type="preview"
        )
        self.client.credentials()
        self.assertEqual(self.grant().status_code, 401)
        self.assertEqual(self.client.get(reverse("admin-permission-list")).status_code, 401)
        self.assertEqual(self.revoke(existing.pk).status_code, 401)

        blocked = make_user("blocked_admin", role="ADMIN", account_status="blocked")
        use_token(self.client, blocked)
        self.assertEqual(self.grant().status_code, 403)
        self.assertEqual(self.revoke(existing.pk).status_code, 403)
        self.assert_nothing_changed(permissions=1)


class ListPermissionTests(PermissionApiBase):
    def setUp(self):
        super().setUp()
        self.resource2 = self.make_resource()
        self.group = Group.objects.create(name="g")
        self.p1 = CustomPermission.objects.create(
            user=self.member, resource=self.resource, permission_type="download"
        )
        self.p2 = CustomPermission.objects.create(
            user=self.other, resource=self.resource, permission_type="online_read"
        )
        self.p3 = CustomPermission.objects.create(
            group=self.group, resource=self.resource2, permission_type="preview"
        )
        self.p4 = CustomPermission.objects.create(
            user=self.member,
            resource=self.resource2,
            permission_type="download",
            is_active=False,
            revoked_at=timezone.now(),
        )
        self.url = reverse("admin-permission-list")

    def ids(self, **params):
        res = self.client.get(self.url, params)
        self.assertEqual(res.status_code, 200)
        return {item["id"] for item in res.data["results"]}

    def test_filters(self):
        self.assertEqual(self.ids(), {self.p1.id, self.p2.id, self.p3.id, self.p4.id})
        self.assertEqual(self.ids(user_id=self.member.pk), {self.p1.id, self.p4.id})
        self.assertEqual(self.ids(group_id=self.group.pk), {self.p3.id})
        self.assertEqual(self.ids(resource_id=self.resource2.pk), {self.p3.id, self.p4.id})
        self.assertEqual(self.ids(permission_type="download"), {self.p1.id, self.p4.id})
        self.assertEqual(self.ids(is_active="false"), {self.p4.id})
        self.assertEqual(self.ids(is_active="true"), {self.p1.id, self.p2.id, self.p3.id})
        self.assertEqual(
            self.ids(user_id=self.member.pk, resource_id=self.resource2.pk), {self.p4.id}
        )

    def test_newest_first_and_pagination(self):
        res = self.client.get(self.url, {"page_size": 2})
        self.assertEqual(res.data["count"], 4)
        self.assertEqual([item["id"] for item in res.data["results"]], [self.p4.id, self.p3.id])
        self.assertIsNotNone(res.data["next"])

    def test_status_is_computed_from_server_time(self):
        now = timezone.now()
        expired = CustomPermission.objects.create(
            user=self.librarian,
            resource=self.resource,
            permission_type="preview",
            start_date=now - timedelta(days=3),
            end_date=now - timedelta(days=1),
        )
        scheduled = CustomPermission.objects.create(
            user=self.librarian,
            resource=self.resource,
            permission_type="view_metadata",
            start_date=now + timedelta(days=1),
        )
        res = self.client.get(self.url, {"page_size": 50})
        statuses = {item["id"]: item["status"] for item in res.data["results"]}
        self.assertEqual(statuses[self.p1.id], "active")
        self.assertEqual(statuses[self.p4.id], "revoked")
        self.assertEqual(statuses[expired.id], "expired")
        self.assertEqual(statuses[scheduled.id], "scheduled")

    def test_invalid_filters_return_400(self):
        bad = [
            {"user_id": "abc"},
            {"user_id": "0"},
            {"group_id": "-1"},
            {"resource_id": "99999999999999999999"},
            {"is_active": "maybe"},
            {"permission_type": "delete"},
        ]
        for params in bad:
            with self.subTest(params=params):
                res = self.client.get(self.url, params)
                self.assertEqual(res.status_code, 400)
                self.assertEqual(res.data["code"], "invalid_filter")


class RevokePermissionTests(PermissionApiBase):
    def test_revoke_sets_fields_and_records_audit(self):
        granted = self.grant()
        res = self.revoke(granted.data["id"])
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data["is_active"])
        self.assertIsNotNone(res.data["revoked_at"])
        self.assertEqual(res.data["status"], "revoked")

        permission = CustomPermission.objects.get(pk=granted.data["id"])
        self.assertFalse(permission.is_active)
        self.assertIsNotNone(permission.revoked_at)

        audit = AuditLog.objects.get(action_type="permission.revoke")
        self.assertEqual(audit.actor, self.admin)
        self.assertEqual(audit.target_entity, "custom_permissions")
        self.assertEqual(audit.target_id, permission.pk)

    def test_revoking_twice_returns_409_and_records_one_audit(self):
        granted = self.grant()
        self.revoke(granted.data["id"])
        res = self.revoke(granted.data["id"])
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "already_revoked")
        self.assertEqual(AuditLog.objects.filter(action_type="permission.revoke").count(), 1)

    def test_unknown_permission_returns_404(self):
        res = self.revoke(999999)
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.data["code"], "permission_not_found")

    def test_revoke_takes_effect_on_the_next_request(self):
        granted = self.grant(permission_type="view_metadata")
        detail_url = reverse("resource-detail", kwargs={"pk": self.resource.pk})
        list_url = reverse("resource-list-create")

        use_token(self.client, self.member)
        self.assertEqual(self.client.get(detail_url).status_code, 200)
        listed = {item["id"] for item in self.client.get(list_url).data["results"]}
        self.assertIn(self.resource.pk, listed)

        use_token(self.client, self.admin)
        self.assertEqual(self.revoke(granted.data["id"]).status_code, 200)

        use_token(self.client, self.member)
        self.assertEqual(self.client.get(detail_url).status_code, 404)
        listed = {item["id"] for item in self.client.get(list_url).data["results"]}
        self.assertNotIn(self.resource.pk, listed)

    def test_non_object_body_is_rejected_without_change(self):
        granted = self.grant()
        res = self.revoke(granted.data["id"], payload=[])
        self.assertEqual(res.status_code, 400)
        permission = CustomPermission.objects.get(pk=granted.data["id"])
        self.assertTrue(permission.is_active)