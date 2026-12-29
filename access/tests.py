from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.test import TestCase
from django.utils import timezone

from subscriptions.models import SubscriptionPlan, UserSubscription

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
MANAGER_ROLES = ("LIBRARIAN", "ADMIN")


def make_user(username, role="MEMBER", account_status="active"):
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password=PASSWORD,
        role=role,
        account_status=account_status,
    )


def make_resource(policy="public", status="published"):
    return SimpleNamespace(pk=1, status=status, access_policy=policy)


def make_plan():
    return SubscriptionPlan.objects.create(
        title="plan",
        duration_days=90,
        price=Decimal("100.00"),
        download_limit=10,
    )


def give_subscription(user, status="active", start_days=-10, end_days=20):
    now = timezone.now()
    return UserSubscription.objects.create(
        user=user,
        plan=make_plan(),
        status=status,
        start_date=now + timedelta(days=start_days),
        end_date=now + timedelta(days=end_days),
    )


class AccessMatrixTests(TestCase):
    def setUp(self):
        self.guest = AnonymousUser()
        self.member = make_user("ali")

    def test_guest_gets_only_metadata_and_preview_of_public_resources(self):
        resource = make_resource("public")
        for op in (VIEW_METADATA, PREVIEW):
            self.assertTrue(can_access(self.guest, resource, op))
        for op in (ONLINE_READ, DOWNLOAD):
            decision = check_access(self.guest, resource, op)
            self.assertFalse(decision.allowed)
            self.assertEqual(decision.reason, "login_required")

    def test_guest_cannot_access_members_or_confidential_resources(self):
        for policy in ("members", "confidential"):
            for op in OPERATIONS:
                with self.subTest(policy=policy, op=op):
                    self.assertFalse(can_access(self.guest, make_resource(policy), op))

    def test_active_member_gets_everything_on_public_resources(self):
        for op in OPERATIONS:
            self.assertTrue(can_access(self.member, make_resource("public"), op))

    def test_member_without_subscription_sees_members_resource_but_cannot_read(self):
        resource = make_resource("members")
        self.assertTrue(can_access(self.member, resource, VIEW_METADATA))
        self.assertTrue(can_access(self.member, resource, PREVIEW))
        for op in (ONLINE_READ, DOWNLOAD):
            decision = check_access(self.member, resource, op)
            self.assertFalse(decision.allowed)
            self.assertEqual(decision.reason, "subscription_required")

    def test_active_subscription_without_coverage_keeps_metadata_only(self):
        give_subscription(self.member)
        resource = make_resource("members")
        for op in (VIEW_METADATA, PREVIEW):
            self.assertTrue(can_access(self.member, resource, op))
        for op in (ONLINE_READ, DOWNLOAD):
            self.assertFalse(can_access(self.member, resource, op))

    def test_expired_canceled_or_not_started_subscription_grants_nothing(self):
        resource = make_resource("members")
        cases = [
            ("expired by time", {"status": "active", "start_days": -60, "end_days": -1}),
            ("canceled", {"status": "canceled"}),
            ("not started", {"status": "active", "start_days": 5, "end_days": 35}),
        ]
        for name, kwargs in cases:
            with self.subTest(case=name):
                user = make_user(f"user_{name.replace(' ', '_')}")
                give_subscription(user, **kwargs)
                self.assertFalse(can_access(user, resource, DOWNLOAD))

    def test_subscription_never_opens_confidential_resources(self):
        give_subscription(self.member)
        resource = make_resource("confidential")
        for op in OPERATIONS:
            decision = check_access(self.member, resource, op)
            self.assertFalse(decision.allowed)
            self.assertEqual(decision.reason, "permission_required")

    def test_researcher_role_alone_does_not_open_confidential_resources(self):
        researcher = make_user("rita", role="RESEARCHER")
        for op in OPERATIONS:
            self.assertFalse(can_access(researcher, make_resource("confidential"), op))

    def test_custom_permission_grants_only_its_own_operation(self):
        resource = make_resource("confidential")
        with mock.patch(
            "access.services.has_custom_permission",
            side_effect=lambda user, res, op: op == DOWNLOAD,
        ):
            self.assertTrue(can_access(self.member, resource, DOWNLOAD))
            for op in (VIEW_METADATA, PREVIEW, ONLINE_READ):
                self.assertFalse(can_access(self.member, resource, op))

    def test_custom_permission_is_independent_of_subscription_expiry(self):
        give_subscription(self.member, status="active", start_days=-60, end_days=-1)
        resource = make_resource("members")
        self.assertFalse(can_access(self.member, resource, ONLINE_READ))
        with mock.patch("access.services.has_custom_permission", return_value=True):
            decision = check_access(self.member, resource, ONLINE_READ)
        self.assertTrue(decision.allowed)
        self.assertEqual(decision.reason, "custom_permission")

    def test_draft_and_archived_resources_are_hidden_from_non_managers(self):
        for status in ("draft", "archived"):
            resource = make_resource("public", status=status)
            for user in (self.guest, self.member):
                with self.subTest(status=status, user=str(user)):
                    decision = check_access(user, resource, VIEW_METADATA)
                    self.assertFalse(decision.allowed)
                    self.assertEqual(decision.reason, "resource_unavailable")

    def test_managers_can_view_and_preview_every_resource(self):
        for role in MANAGER_ROLES:
            user = make_user(f"mgr_{role.lower()}", role=role)
            for policy in ("public", "members", "confidential"):
                for status in ("published", "draft", "archived"):
                    for op in (VIEW_METADATA, PREVIEW):
                        with self.subTest(role=role, policy=policy, status=status, op=op):
                            decision = check_access(user, make_resource(policy, status), op)
                            self.assertTrue(decision.allowed)
                            self.assertEqual(decision.reason, "manager")

    def test_managers_can_read_and_download_non_confidential_resources(self):
        for role in MANAGER_ROLES:
            user = make_user(f"mgr_{role.lower()}", role=role)
            for policy in ("public", "members"):
                for status in ("published", "draft", "archived"):
                    for op in (ONLINE_READ, DOWNLOAD):
                        with self.subTest(role=role, policy=policy, status=status, op=op):
                            self.assertTrue(
                                can_access(user, make_resource(policy, status), op)
                            )

    def test_managers_need_custom_permission_to_read_or_download_confidential(self):
        for role in MANAGER_ROLES:
            user = make_user(f"mgr_{role.lower()}", role=role)
            for status in ("published", "draft", "archived"):
                for op in (ONLINE_READ, DOWNLOAD):
                    with self.subTest(role=role, status=status, op=op):
                        decision = check_access(
                            user, make_resource("confidential", status), op
                        )
                        self.assertFalse(decision.allowed)
                        self.assertEqual(decision.reason, "permission_required")

    def test_manager_with_custom_permission_can_use_only_that_operation(self):
        for role in MANAGER_ROLES:
            user = make_user(f"mgr_{role.lower()}", role=role)
            resource = make_resource("confidential")
            with mock.patch(
                "access.services.has_custom_permission",
                side_effect=lambda u, res, op: op == DOWNLOAD,
            ):
                decision = check_access(user, resource, DOWNLOAD)
                self.assertTrue(decision.allowed)
                self.assertEqual(decision.reason, "custom_permission")
                self.assertFalse(can_access(user, resource, ONLINE_READ))

    def test_blocked_and_inactive_accounts_are_denied_everywhere(self):
        for account_status in ("blocked", "inactive"):
            user = make_user(f"u_{account_status}", account_status=account_status)
            for op in OPERATIONS:
                with self.subTest(account_status=account_status, op=op):
                    decision = check_access(user, make_resource("public"), op)
                    self.assertFalse(decision.allowed)
                    self.assertEqual(decision.reason, "account_inactive")

    def test_blocked_admin_is_denied(self):
        admin = make_user("bad_admin", role="ADMIN", account_status="blocked")
        self.assertFalse(can_access(admin, make_resource("public"), VIEW_METADATA))

    def test_unknown_operation_raises_error(self):
        with self.assertRaises(ValueError):
            can_access(self.member, make_resource("public"), "delete")

    def test_unknown_policy_is_denied(self):
        self.assertFalse(can_access(self.member, make_resource("weird"), VIEW_METADATA))
