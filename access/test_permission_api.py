import uuid
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from audit.models import AuditLog
from resources.models import Category, Collection, DigitalResource, Publisher

from .models import CustomPermission
from .services import DOWNLOAD, PREVIEW, accessible_resources, can_access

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
    def grant_many(self, operations, **overrides):
        body = {"user_id": self.member.pk, "resource_id": self.resource.pk, "permission_types": operations}
        return self.client.post(reverse("admin-permission-create"), {**body, **overrides}, format="json")

    def test_batch_permissions_are_audited_and_revoked_independently(self):
        res = self.grant_many(["online_read", "download"])
        self.assertEqual(res.status_code, 201)
        read, download = res.data
        self.assertEqual([read["permission_type"], download["permission_type"]], ["online_read", "download"])
        self.assertEqual(read["start_date"], download["start_date"])
        self.assertCountEqual(
            AuditLog.objects.filter(action_type="permission.grant").values_list("target_id", flat=True),
            [read["id"], download["id"]],
        )
        self.assertEqual(self.revoke(download["id"]).status_code, 200)
        self.assertTrue(can_access(self.member, self.resource, "online_read"))
        self.assertFalse(can_access(self.member, self.resource, DOWNLOAD))

    def test_batch_overlap_does_not_grant_remaining_operations(self):
        self.grant()
        res = self.grant_many(["preview", "download"])
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["conflicts"], ["download"])
        self.assertEqual(CustomPermission.objects.count(), 1)
        self.assertEqual(AuditLog.objects.count(), 1)

    def test_invalid_or_ambiguous_batch_is_rejected(self):
        for values in ([], ["preview", "preview"], ["download", "unknown"], "download"):
            self.assertEqual(self.grant_many(values).status_code, 400)
        self.assertEqual(self.grant_many(["preview"], permission_type="download").status_code, 400)
        self.assert_nothing_changed()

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


class GroupListTests(PermissionApiBase):
    def test_group_picker_returns_only_ids_and_names_in_stable_order(self):
        Group.objects.create(name="Zeta")
        first = Group.objects.create(name="Alpha")
        response = self.client.get("/api/admin/groups/", {"page_size": 1})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertTrue(response.data["next"])
        self.assertEqual(response.data["results"], [{"id": first.pk, "name": first.name}])

    def test_only_active_admins_can_list_groups(self):
        url = reverse("admin-group-list")
        self.client.credentials()
        self.assertEqual(self.client.get(url).status_code, 401)
        for user in (self.member, self.librarian, make_user("blocked", "ADMIN", "blocked")):
            use_token(self.client, user)
            self.assertEqual(self.client.get(url).status_code, 403)


class PermissionWindowTests(PermissionApiBase):
    def test_scheduled_grants_can_be_adjacent_or_separated_in_either_order(self):
        now = timezone.now()
        dates = [(now + timedelta(days=i)).isoformat() for i in range(7)]
        for start, end in [(2, 3), (0, 2), (3, 4), (5, 6)]:
            response = self.grant(start_date=dates[start], end_date=dates[end])
            self.assertEqual(response.status_code, 201)
        self.assertEqual(self.grant(start_date=dates[6]).status_code, 201)

    def test_overlap_including_open_ended_grant_is_rejected(self):
        dates = [(timezone.now() + timedelta(days=i)).isoformat() for i in range(6)]
        self.assertEqual(self.grant(start_date=dates[2], end_date=dates[4]).status_code, 201)
        for start, end in [(1, 3), (3, 5), (1, 5), (2, 3), (1, None)]:
            response = self.grant(start_date=dates[start], end_date=dates[end] if end else None)
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.data["code"], "duplicate_permission")
        self.assertEqual(AuditLog.objects.count(), 1)


class CollectionPermissionTests(PermissionApiBase):
    def setUp(self):
        super().setUp()
        self.collection = Collection.objects.create(title="Special", created_by=self.admin)
        self.collection.resources.add(self.resource)
        self.target = {"resource_id": None, "collection_id": self.collection.pk}

    def test_exactly_one_target_and_existing_collection_required(self):
        for data in ({"resource_id": None}, {"collection_id": self.collection.pk}):
            self.assertEqual(self.grant(**data).status_code, 400)
            with self.assertRaises(IntegrityError), transaction.atomic():
                CustomPermission.objects.create(
                    user=self.member, permission_type=DOWNLOAD,
                    resource_id=data.get("resource_id", self.resource.pk),
                    collection_id=data.get("collection_id"),
                )
        response = self.grant(resource_id=None, collection_id=999999)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.data["code"], "collection_not_found")
        self.assert_nothing_changed()

    def test_grant_filter_and_revoke_with_collection_only_payload(self):
        response = self.client.post(reverse("admin-permission-create"), {
            "collection_id": self.collection.pk, "user_id": self.member.pk,
            "permission_type": "view_metadata",
        }, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertIsNone(response.data["resource"])
        self.assertEqual(response.data["collection"], {"id": self.collection.pk, "title": "Special"})
        self.assertEqual(self.grant(permission_type="view_metadata").status_code, 201)
        url = reverse("admin-permission-list")
        filtered = self.client.get(url, {"collection_id": self.collection.pk})
        self.assertEqual(filtered.data["results"], [response.data])
        self.assertEqual(self.client.get(url, {"collection_id": -1}).status_code, 400)
        self.assertEqual(self.revoke(response.data["id"]).status_code, 200)
        self.assertTrue(can_access(self.member, self.resource, "view_metadata"))

    def test_group_grant_follows_membership_and_revocation(self):
        group = Group.objects.create(name="Readers")
        group.user_set.add(self.member)
        args = dict(self.target, user_id=None, group_id=group.pk)
        result = self.grant(**args)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(self.grant(**args).status_code, 409)
        self.assertFalse(can_access(self.other, self.resource, DOWNLOAD))
        self.assertFalse(can_access(self.member, self.resource, PREVIEW))
        self.assertFalse(can_access(self.member, self.make_resource(), DOWNLOAD))
        self.assertTrue(can_access(self.member, self.resource, DOWNLOAD))
        self.collection.resources.remove(self.resource)
        self.assertFalse(can_access(self.member, self.resource, DOWNLOAD))
        self.collection.resources.add(self.resource)
        self.assertEqual(self.revoke(result.data["id"]).status_code, 200)
        self.assertFalse(can_access(self.member, self.resource, DOWNLOAD))

    def test_list_and_detail_agree_without_duplicate_or_unpublished_results(self):
        self.collection.resources.add(self.make_resource(status="draft"), self.make_resource(status="archived"))
        other = Collection.objects.create(title="Other", created_by=self.admin)
        other.resources.add(self.resource)
        grants = [
            self.grant(resource_id=None, collection_id=c.pk, permission_type="view_metadata")
            for c in (self.collection, other)
        ]
        detail = reverse("resource-detail", kwargs={"pk": self.resource.pk})
        for index in range(3):
            use_token(self.client, self.member)
            result = self.client.get(reverse("resource-list-create"))
            self.assertEqual(result.data["count"], 1 if index < 2 else 0)
            self.assertEqual(self.client.get(detail).status_code, 200 if index < 2 else 404)
            if index < 2:
                use_token(self.client, self.admin)
                self.assertEqual(self.revoke(grants[index].data["id"]).status_code, 200)

    def test_scheduled_and_expired_collection_grants_are_ineffective(self):
        now = timezone.now()
        for offset in (-3, 1):
            result = self.grant(
                **self.target, start_date=(now + timedelta(days=offset)).isoformat(),
                end_date=(now + timedelta(days=offset + 1)).isoformat(),
            )
            self.assertEqual(result.status_code, 201)
        self.assertFalse(can_access(self.member, self.resource, DOWNLOAD))
        self.assertFalse(accessible_resources(self.member, DigitalResource.objects.all(), DOWNLOAD).exists())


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
        self.assertIsNone(res.data["results"][0]["revoked_by"])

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
    def test_revocation_displays_the_actual_actor_in_the_response_and_list(self):
        granted = self.grant().data
        self.assertIsNone(granted["revoked_by"])
        other_admin = make_user("second_admin", role="ADMIN")
        use_token(self.client, other_admin)
        revoked = self.revoke(granted["id"], {"revoked_by": self.admin.pk}).data
        use_token(self.client, self.admin)
        listed = self.client.get(reverse("admin-permission-create")).data["results"][0]
        for item in (revoked, listed):
            self.assertEqual(item["granted_by"]["id"], self.admin.pk)
            self.assertEqual(item["revoked_by"], {"id": other_admin.pk, "username": other_admin.username})
            self.assertEqual(item["revoked_at"], revoked["revoked_at"])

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
