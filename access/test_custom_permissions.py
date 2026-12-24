import uuid
from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from resources.models import Category, DigitalResource, Publisher
from subscriptions.models import SubscriptionPlan, UserSubscription

from .models import CustomPermission
from .services import (
    DOWNLOAD,
    ONLINE_READ,
    OPERATIONS,
    PREVIEW,
    VIEW_METADATA,
    can_access,
    check_access,
)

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


def give_subscription(user, status="active", start_days=-10, end_days=20):
    plan = SubscriptionPlan.objects.create(
        title="plan",
        duration_days=90,
        price=Decimal("100.00"),
        download_limit=10,
    )
    now = timezone.now()
    return UserSubscription.objects.create(
        user=user,
        plan=plan,
        status=status,
        start_date=now + timedelta(days=start_days),
        end_date=now + timedelta(days=end_days),
    )


class PermissionTestBase(TestCase):
    def setUp(self):
        self.librarian = make_user("lib", role="LIBRARIAN")
        self.member = make_user("ali")
        self.category = Category.objects.create(name="Test Category", slug="test-category")
        self.publisher = Publisher.objects.create(name="Test Publisher")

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

    def grant(self, resource, operation, user=None, group=None, **kwargs):
        if user is None and group is None:
            user = self.member
        return CustomPermission.objects.create(
            user=user,
            group=group,
            resource=resource,
            permission_type=operation,
            **kwargs,
        )


class CustomPermissionAccessTests(PermissionTestBase):
    def test_permission_applies_only_to_its_resource_and_operation(self):
        first = self.make_resource()
        second = self.make_resource()
        self.grant(first, DOWNLOAD)
        self.assertTrue(can_access(self.member, first, DOWNLOAD))
        self.assertFalse(can_access(self.member, first, ONLINE_READ))
        self.assertFalse(can_access(self.member, second, DOWNLOAD))

    def test_each_operation_is_independent(self):
        resource = self.make_resource()
        for operation in OPERATIONS:
            with self.subTest(operation=operation):
                user = make_user(f"user_{operation}")
                self.grant(resource, operation, user=user)
                for other in OPERATIONS:
                    self.assertEqual(
                        can_access(user, resource, other),
                        other == operation,
                    )

    def test_permission_window_boundaries(self):
        resource = self.make_resource()
        start = timezone.now() + timedelta(days=1)
        end = start + timedelta(days=7)
        self.grant(resource, DOWNLOAD, start_date=start, end_date=end)
        cases = [
            ("before start", start - timedelta(seconds=1), False),
            ("exactly at start", start, True),
            ("inside window", start + timedelta(days=3), True),
            ("one second before end", end - timedelta(seconds=1), True),
            ("exactly at end", end, False),
            ("after end", end + timedelta(seconds=1), False),
        ]
        for name, moment, expected in cases:
            with self.subTest(case=name):
                with mock.patch("django.utils.timezone.now", return_value=moment):
                    self.assertEqual(can_access(self.member, resource, DOWNLOAD), expected)

    def test_open_ended_permission_has_no_expiry(self):
        resource = self.make_resource()
        self.grant(resource, DOWNLOAD)
        far_future = timezone.now() + timedelta(days=3650)
        with mock.patch("django.utils.timezone.now", return_value=far_future):
            self.assertTrue(can_access(self.member, resource, DOWNLOAD))

    def test_revoked_or_deactivated_permission_grants_nothing(self):
        resource = self.make_resource()
        permission = self.grant(resource, DOWNLOAD)
        self.assertTrue(can_access(self.member, resource, DOWNLOAD))

        permission.is_active = False
        permission.save()
        self.assertFalse(can_access(self.member, resource, DOWNLOAD))

        permission.is_active = True
        permission.revoked_at = timezone.now()
        permission.save()
        self.assertFalse(can_access(self.member, resource, DOWNLOAD))

    def test_group_permission_follows_group_membership(self):
        resource = self.make_resource()
        group = Group.objects.create(name="reading-group")
        self.grant(resource, ONLINE_READ, group=group)
        self.assertFalse(can_access(self.member, resource, ONLINE_READ))
        self.member.groups.add(group)
        self.assertTrue(can_access(self.member, resource, ONLINE_READ))
        self.member.groups.remove(group)
        self.assertFalse(can_access(self.member, resource, ONLINE_READ))

    def test_permission_for_another_user_grants_nothing(self):
        resource = self.make_resource()
        other = make_user("sara")
        self.grant(resource, DOWNLOAD, user=other)
        self.assertFalse(can_access(self.member, resource, DOWNLOAD))
        self.assertTrue(can_access(other, resource, DOWNLOAD))

    def test_researcher_needs_explicit_permission_for_confidential_resource(self):
        researcher = make_user("rita", role="RESEARCHER")
        resource = self.make_resource()
        self.assertFalse(can_access(researcher, resource, ONLINE_READ))
        self.grant(resource, ONLINE_READ, user=researcher)
        self.assertTrue(can_access(researcher, resource, ONLINE_READ))
        self.assertFalse(can_access(researcher, resource, DOWNLOAD))

    def test_valid_permission_survives_subscription_expiry(self):
        resource = self.make_resource(policy="members")
        give_subscription(self.member, status="active", start_days=-60, end_days=-1)
        self.assertFalse(can_access(self.member, resource, ONLINE_READ))
        self.grant(resource, ONLINE_READ)
        decision = check_access(self.member, resource, ONLINE_READ)
        self.assertTrue(decision.allowed)
        self.assertEqual(decision.reason, "custom_permission")

    def test_blocked_user_with_valid_permission_is_denied(self):
        resource = self.make_resource()
        blocked = make_user("bad", account_status="blocked")
        self.grant(resource, DOWNLOAD, user=blocked)
        decision = check_access(blocked, resource, DOWNLOAD)
        self.assertFalse(decision.allowed)
        self.assertEqual(decision.reason, "account_inactive")

    def test_draft_resource_stays_hidden_even_with_permission(self):
        resource = self.make_resource(status="draft")
        self.grant(resource, VIEW_METADATA)
        decision = check_access(self.member, resource, VIEW_METADATA)
        self.assertFalse(decision.allowed)
        self.assertEqual(decision.reason, "resource_unavailable")

    def test_light_operations_on_confidential_resource_also_need_permission(self):
        resource = self.make_resource()
        for operation in (VIEW_METADATA, PREVIEW):
            self.assertFalse(can_access(self.member, resource, operation))


class CustomPermissionConstraintTests(PermissionTestBase):
    def test_database_rejects_invalid_permissions(self):
        resource = self.make_resource()
        group = Group.objects.create(name="g")
        now = timezone.now()
        cases = {
            "both user and group": {"user": self.member, "group": group, "permission_type": "download"},
            "neither user nor group": {"permission_type": "download"},
            "end before start": {
                "user": self.member,
                "permission_type": "download",
                "start_date": now,
                "end_date": now - timedelta(days=1),
            },
            "end equals start": {
                "user": self.member,
                "permission_type": "download",
                "start_date": now,
                "end_date": now,
            },
            "invalid type": {"user": self.member, "permission_type": "delete"},
        }
        for name, kwargs in cases.items():
            with self.subTest(case=name):
                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        CustomPermission.objects.create(resource=resource, **kwargs)


class ManagerConfidentialAccessTests(PermissionTestBase):
    def setUp(self):
        super().setUp()
        self.managers = {
            "librarian": make_user("mgr_librarian", role="LIBRARIAN"),
            "admin": make_user("mgr_admin", role="ADMIN"),
        }

    def test_managers_without_permission_see_confidential_but_cannot_read_or_download(self):
        for status in ("published", "draft", "archived"):
            resource = self.make_resource("confidential", status)
            for name, manager in self.managers.items():
                for operation in (VIEW_METADATA, PREVIEW):
                    with self.subTest(manager=name, status=status, operation=operation):
                        self.assertTrue(can_access(manager, resource, operation))
                for operation in (ONLINE_READ, DOWNLOAD):
                    with self.subTest(manager=name, status=status, operation=operation):
                        decision = check_access(manager, resource, operation)
                        self.assertFalse(decision.allowed)
                        self.assertEqual(decision.reason, "permission_required")

    def test_managers_with_valid_permission_can_use_only_that_operation(self):
        resource = self.make_resource("confidential")
        for name, manager in self.managers.items():
            with self.subTest(manager=name):
                self.grant(resource, DOWNLOAD, user=manager)
                decision = check_access(manager, resource, DOWNLOAD)
                self.assertTrue(decision.allowed)
                self.assertEqual(decision.reason, "custom_permission")
                self.assertFalse(can_access(manager, resource, ONLINE_READ))

    def test_permission_of_another_user_does_not_help_a_manager(self):
        resource = self.make_resource("confidential")
        self.grant(resource, DOWNLOAD, user=self.member)
        for manager in self.managers.values():
            self.assertFalse(can_access(manager, resource, DOWNLOAD))

    def test_expired_or_revoked_permission_does_not_help_a_manager(self):
        resource = self.make_resource("confidential")
        manager = self.managers["admin"]
        now = timezone.now()
        self.grant(
            resource,
            DOWNLOAD,
            user=manager,
            start_date=now - timedelta(days=2),
            end_date=now - timedelta(days=1),
        )
        self.assertFalse(can_access(manager, resource, DOWNLOAD))

        permission = self.grant(resource, ONLINE_READ, user=manager)
        self.assertTrue(can_access(manager, resource, ONLINE_READ))
        permission.is_active = False
        permission.save()
        self.assertFalse(can_access(manager, resource, ONLINE_READ))

    def test_group_permission_works_for_a_manager(self):
        resource = self.make_resource("confidential")
        manager = self.managers["librarian"]
        group = Group.objects.create(name="managers-group")
        self.grant(resource, ONLINE_READ, group=group)
        self.assertFalse(can_access(manager, resource, ONLINE_READ))
        manager.groups.add(group)
        self.assertTrue(can_access(manager, resource, ONLINE_READ))

    def test_blocked_manager_with_permission_is_denied(self):
        resource = self.make_resource("confidential")
        blocked = make_user("blocked_admin", role="ADMIN", account_status="blocked")
        self.grant(resource, DOWNLOAD, user=blocked)
        decision = check_access(blocked, resource, DOWNLOAD)
        self.assertFalse(decision.allowed)
        self.assertEqual(decision.reason, "account_inactive")

    def test_managers_still_read_and_download_non_confidential_resources(self):
        for policy in ("public", "members"):
            for status in ("published", "draft", "archived"):
                resource = self.make_resource(policy, status)
                for manager in self.managers.values():
                    for operation in (ONLINE_READ, DOWNLOAD):
                        with self.subTest(policy=policy, status=status, operation=operation):
                            self.assertTrue(can_access(manager, resource, operation))