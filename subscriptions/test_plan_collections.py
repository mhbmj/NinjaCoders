import tempfile
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from access.models import CustomPermission
from access.services import DOWNLOAD, ONLINE_READ, accessible_resources, check_access
from audit.models import AuditLog
from resources.models import Collection, DigitalResource
from .models import PlanCollection, SubscriptionPlan, UserSubscription


class CoverageTests(APITestCase):
    def setUp(self):
        users = get_user_model().objects
        self.admin = users.create_user("owner", "owner@example.org", role="ADMIN")
        self.member = users.create_user("reader", "reader@example.org")
        self.plan = SubscriptionPlan.objects.create(title="monthly", duration_days=30, price=1, download_limit=5)
        self.sub = UserSubscription.objects.create(
            user=self.member, plan=self.plan, start_date=timezone.now(), end_date=timezone.now() + timedelta(days=30)
        )
        self.group = Collection.objects.create(title="Science", created_by=self.admin)
        self.book = DigitalResource.objects.create(created_by=self.admin, status="published", access_policy="members")
        self.group.resources.add(self.book)
        self.url = reverse("admin-plan-collections", args=[self.plan.pk])

    def put(self, ids, before=None):
        return self.client.put(self.url, {"collection_ids": ids, "previous_collection_ids": before or []}, format="json")

    def assert_access(self, expected):
        for operation in (ONLINE_READ, DOWNLOAD):
            decision = check_access(self.member, self.book, operation)
            self.assertEqual(decision.allowed, expected)
            if expected:
                self.assertEqual(decision.reason, "subscription")
            visible = accessible_resources(self.member, DigitalResource.objects.all(), operation)
            self.assertEqual(visible.filter(pk=self.book.pk).count(), int(expected))

    def test_only_admin_can_manage_coverage(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)
        librarian = get_user_model().objects.create_user("lib", "lib@example.org", role="LIBRARIAN")
        for user in [self.member, librarian]:
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.url).status_code, 403)
            self.assertEqual(self.put([self.group.pk]).status_code, 403)
        self.assertFalse(PlanCollection.objects.exists())

    def test_update_is_audited_idempotent_and_rejects_stale_edits(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get(self.url).data["collection_ids"], [])
        ids = [self.group.pk]
        self.assertEqual(self.put(ids).data["collection_ids"], ids)
        self.assertEqual(self.put(ids).status_code, 200)
        self.assertEqual(self.put([]).status_code, 409)
        event = AuditLog.objects.get(action_type="subscription_plan.coverage_changed")
        self.assertEqual((event.actor, event.target_id), (self.admin, self.plan.pk))
        self.assert_access(True)
        self.assertEqual(self.put([], ids).status_code, 200)
        self.assert_access(False)

    def test_invalid_selection_does_not_remove_existing_links(self):
        self.client.force_authenticate(self.admin)
        self.plan.collections.add(self.group)
        for ids in ([self.group.pk] * 2, [-1], [self.group.pk + 500], None):
            self.assertEqual(self.put(ids, [self.group.pk]).status_code, 400)
        self.assertEqual(self.client.put(self.url, {}, format="json").status_code, 400)
        self.assert_access(True)
        with self.assertRaises(IntegrityError), transaction.atomic():
            PlanCollection.objects.create(plan=self.plan, collection=self.group)

    def test_unrelated_plans_and_multiple_matching_collections(self):
        other = SubscriptionPlan.objects.create(title="other", duration_days=1, price=1, download_limit=1)
        other.collections.add(self.group)
        self.assert_access(False)
        extra = Collection.objects.create(title="Extra", created_by=self.admin)
        self.plan.collections.add(extra)
        self.assert_access(False)
        self.plan.collections.add(self.group)
        extra.resources.add(self.book)
        self.assert_access(True)
        self.group.delete()
        self.assert_access(True)
        extra.resources.remove(self.book)
        self.assert_access(False)

    def test_plan_never_overrides_confidentiality(self):
        self.plan.collections.add(self.group)
        self.book.access_policy = "inherit"
        self.book.save()
        self.assert_access(True)
        private = Collection.objects.create(title="Private", is_confidential=True, created_by=self.admin)
        private.resources.add(self.book)
        self.plan.collections.add(private)
        self.assert_access(False)
        self.book.access_policy = "confidential"
        self.book.save()
        self.assert_access(False)
        CustomPermission.objects.create(user=self.member, resource=self.book, permission_type=ONLINE_READ)
        self.assertEqual(check_access(self.member, self.book, ONLINE_READ).reason, "custom_permission")
        self.assertFalse(check_access(self.member, self.book, DOWNLOAD).allowed)

    def test_time_boundaries_cancellation_and_disabled_plan(self):
        self.plan.collections.add(self.group)
        with patch("access.services.timezone.now", return_value=self.sub.start_date - timedelta(seconds=1)):
            self.assert_access(False)
        with patch("access.services.timezone.now", return_value=self.sub.start_date):
            self.assert_access(True)
        with patch("access.services.timezone.now", return_value=self.sub.end_date):
            self.assert_access(False)
        self.plan.is_active = False
        self.plan.save()
        self.assert_access(False)
        self.plan.is_active = True
        self.plan.save()
        self.sub.status = UserSubscription.Status.CANCELED
        self.sub.save()
        self.assert_access(False)

    def test_issued_download_is_rechecked_after_coverage_change(self):
        self.enterContext(override_settings(MEDIA_ROOT=self.enterContext(tempfile.TemporaryDirectory())))
        self.book.file_type = "pdf"
        self.book.file_path.save("test.pdf", ContentFile(b"book"))
        self.client.force_authenticate(self.member)
        link = reverse("resource-download-link", args=[self.book.pk])
        self.assertEqual(self.client.post(link).status_code, 403)
        self.plan.collections.add(self.group)
        url = self.client.post(link).data["download_url"]
        response = self.client.get(url)
        self.assertEqual(b"".join(response.streaming_content), b"book")
        self.plan.collections.clear()
        self.assertEqual(self.client.get(url).status_code, 403)
