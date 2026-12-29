import tempfile
from datetime import timedelta
from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from access.models import CustomPermission
from subscriptions.models import SubscriptionPlan, UserSubscription
from .models import Collection, CollectionResource, DigitalResource


class OnlineReadStartTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        users = get_user_model().objects
        self.reader = users.create_user("reader", "reader@example.org")
        self.admin = users.create_user("boss", "boss@example.org", role="ADMIN")
        self.book = DigitalResource.objects.create(
            created_by=self.admin, status="published", access_policy="confidential", file_type="pdf"
        )
        self.book.file_path.save("internal-filename.pdf", ContentFile(b"test document"))
        self.read_url = reverse("resource-read", args=[self.book.pk])
        self.detail_url = reverse("resource-detail", args=[self.book.pk])
        self.client.force_authenticate(self.reader)

    def grant(self, operation="online_read"):
        return CustomPermission.objects.create(user=self.reader, resource=self.book, permission_type=operation)

    def set_policy(self, policy):
        self.book.access_policy = policy
        self.book.save()

    def assert_denied(self, status, code):
        response = self.client.post(self.read_url)
        self.assertEqual(response.status_code, status, response.data)
        self.assertEqual(response.data["code"], code)
        self.assertNotIn("file_size", response.data)
        self.assertIn("no-store", response["Cache-Control"])

    def test_read_permission_does_not_allow_download(self):
        self.grant("view_metadata")
        self.grant()
        detail = self.client.get(self.detail_url)
        self.assertTrue(detail.data["access"]["online_read"]["allowed"])
        self.assertFalse(detail.data["access"]["download"]["allowed"])
        self.assertEqual(detail.data["online_read_url"], self.read_url)
        response = self.client.post(self.read_url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["file_size"], len(b"test document"))
        self.assertEqual(response.data["version"], self.book.version)
        self.assertNotIn(self.book.file_path.name, str(response.data))
        self.assertIn("no-store", response["Cache-Control"])
        link = self.client.post(reverse("resource-download-link", args=[self.book.pk]))
        self.assertEqual(link.status_code, 403)

    def test_download_permission_does_not_allow_reading(self):
        self.grant("view_metadata")
        self.grant("download")
        detail = self.client.get(self.detail_url)
        self.assertFalse(detail.data["access"]["online_read"]["allowed"])
        self.assertNotIn("online_read_url", detail.data)
        self.assert_denied(403, "permission_required")

    def test_hidden_resource_returns_404(self):
        self.assert_denied(404, "not_found")

    def test_read_grant_alone_works_by_direct_request(self):
        self.grant()
        self.assertEqual(self.client.post(self.read_url).status_code, 200)

    def test_revoked_grant_applies_to_next_request(self):
        self.grant("view_metadata")
        grant = self.grant()
        self.assertEqual(self.client.post(self.read_url).status_code, 200)
        grant.revoked_at = timezone.now()
        grant.save()
        self.assert_denied(403, "permission_required")

    def test_guest_must_log_in(self):
        self.set_policy("public")
        self.client.force_authenticate(None)
        detail = self.client.get(self.detail_url)
        self.assertEqual(detail.data["access"]["online_read"]["reason"], "login_required")
        self.assertEqual(self.client.post(self.read_url).status_code, 401)

    def test_member_reads_public_book(self):
        self.set_policy("public")
        self.assertEqual(self.client.post(self.read_url).status_code, 200)

    def subscribe(self):
        plan = SubscriptionPlan.objects.create(title="monthly", duration_days=30, price=1, download_limit=5)
        now = timezone.now()
        UserSubscription.objects.create(
            user=self.reader, plan=plan, start_date=now, end_date=now + timedelta(days=30)
        )
        return plan

    def test_uncovered_book_requires_an_independent_grant(self):
        self.subscribe()
        self.set_policy("members")
        self.assert_denied(403, "subscription_required")
        self.grant()
        self.assertEqual(self.client.post(self.read_url).status_code, 200)

    def test_reader_rechecks_plan_coverage_for_each_chunk(self):
        self.set_policy("members")
        plan = self.subscribe()
        collection = Collection.objects.create(title="Books", created_by=self.admin)
        collection.resources.add(self.book)
        plan.collections.add(collection)

        detail = self.client.get(self.detail_url)
        self.assertEqual(detail.data["access"]["online_read"], {"allowed": True, "reason": "subscription"})
        self.assertEqual(detail.data["online_read_url"], self.read_url)
        start = self.client.post(self.read_url)
        self.assertEqual(start.status_code, 200, start.data)
        url = start.data["content_url"]
        headers = {"HTTP_X_READ_TICKET": start.data["read_ticket"], "HTTP_RANGE": "bytes=0-1"}
        chunk = self.client.get(url, **headers)
        self.assertEqual(chunk.status_code, 206)
        self.assertEqual(chunk.content, b"te")

        plan.collections.remove(collection)
        denied = self.client.get(url, **headers)
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied.data["code"], "subscription_required")
        self.assert_denied(403, "subscription_required")
        self.assertNotIn("online_read_url", self.client.get(self.detail_url).data)

    def test_plan_coverage_does_not_unlock_confidential_books(self):
        collection = Collection.objects.create(title="Private", created_by=self.admin)
        collection.resources.add(self.book)
        self.subscribe().collections.add(collection)
        self.grant("view_metadata")
        self.assert_denied(403, "permission_required")

    def test_group_permission_on_collection(self):
        group = Group.objects.create(name="lab")
        self.reader.groups.add(group)
        collection = Collection.objects.create(title="c", created_by=self.admin)
        CollectionResource.objects.create(collection=collection, resource=self.book)
        CustomPermission.objects.create(group=group, collection=collection, permission_type="online_read")
        self.assertEqual(self.client.post(self.read_url).status_code, 200)
        self.reader.groups.remove(group)
        self.assert_denied(404, "not_found")

    def test_unpublished_resource_cannot_be_read_even_by_admin(self):
        self.set_policy("public")
        self.client.force_authenticate(self.admin)
        for status in ("draft", "archived"):
            self.book.status = status
            self.book.save()
            self.assert_denied(404, "not_found")

    def test_missing_and_empty_file(self):
        self.set_policy("public")
        path = Path(self.book.file_path.path)
        path.write_bytes(b"")
        self.assert_denied(422, "unreadable_file")
        path.unlink()
        self.assert_denied(404, "not_found")

    def test_request_body_must_be_empty(self):
        self.set_policy("public")
        response = self.client.post(self.read_url, {"user": self.admin.pk}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["code"], "invalid_request")
