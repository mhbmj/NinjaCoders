import tempfile
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from access.models import CustomPermission
from subscriptions.models import SubscriptionPlan, UserSubscription
from .models import DigitalResource


class PrivateDownloadTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        users = get_user_model().objects
        self.reader = users.create_user("reader", "reader@example.org")
        self.other = users.create_user("other", "other@example.org")
        self.book = DigitalResource.objects.create(
            created_by=self.other, status="published", access_policy="confidential", file_type="pdf"
        )
        self.book.file_path.save("internal-filename.pdf", ContentFile(b"test document"))
        self.link_url = reverse("resource-download-link", args=[self.book.pk])
        self.client.force_authenticate(self.reader)

    def grant(self, operation="download"):
        return CustomPermission.objects.create(user=self.reader, resource=self.book, permission_type=operation)

    def issue(self):
        response = self.client.post(self.link_url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["expires_in"], 60)
        self.assertNotIn(self.book.file_path.name, response.data["download_url"])
        return response.data["download_url"]

    def test_member_downloads_public_book_from_detail(self):
        self.book.access_policy = "public"
        self.book.save()
        detail = self.client.get(reverse("resource-detail", args=[self.book.pk]))
        self.assertTrue(detail.data["access"]["download"]["allowed"])
        self.assertEqual(detail.data["download_link_url"], self.link_url)
        self.assertNotIn("file_path", detail.data)
        response = self.client.get(self.issue())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(b"".join(response.streaming_content), b"test document")
        self.assertIn("attachment", response["Content-Disposition"])
        self.assertNotIn("internal-filename", response["Content-Disposition"])
        self.assertIn("no-store", response["Cache-Control"])

    def test_issuing_and_redeeming_require_login_and_same_user(self):
        self.grant()
        url = self.issue()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(url).status_code, 401)
        self.assertEqual(self.client.post(self.link_url).status_code, 401)

    def test_download_grant_is_independent_and_rechecked(self):
        self.grant("online_read")
        self.assertEqual(self.client.post(self.link_url).status_code, 404)
        self.grant("view_metadata")
        self.assertEqual(self.client.post(self.link_url).status_code, 403)
        grant = self.grant()
        url = self.issue()
        grant.revoked_at = timezone.now()
        grant.save()
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_subscription_without_confirmed_collection_coverage(self):
        plan = SubscriptionPlan.objects.create(title="monthly", duration_days=30, price=1, download_limit=5)
        UserSubscription.objects.create(user=self.reader, plan=plan, status="active",
                                        start_date=timezone.now(), end_date=timezone.now()+timedelta(days=30))
        self.book.access_policy = "members"
        self.book.save()
        self.assertEqual(self.client.post(self.link_url).status_code, 403)
        self.grant()
        self.issue()

    def test_expiry_and_invalid_token(self):
        self.grant()
        import time
        now = time.time()
        with patch("django.core.signing.time.time", return_value=now):
            url = self.issue()
        with patch("django.core.signing.time.time", return_value=now + 61):
            self.assertEqual(self.client.get(url).status_code, 410)
        self.assertEqual(self.client.get(reverse("private-file-download"), {"token": "invalid"}).status_code, 400)

    def test_archive_or_new_version_invalidates_download(self):
        self.grant()
        url = self.issue()
        self.book.version += 1
        self.book.save()
        self.assertEqual(self.client.get(url).status_code, 410)
        self.book.status = "archived"
        self.book.save()
        self.assertEqual(self.client.get(url).status_code, 403)
        self.assertEqual(self.client.post(self.link_url).status_code, 404)

    def test_missing_file(self):
        self.grant()
        url = self.issue()
        Path(self.book.file_path.path).unlink()
        self.assertEqual(self.client.get(url).status_code, 404)
