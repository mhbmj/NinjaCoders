import tempfile
import uuid
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from audit.models import ResourceActivityLog
from .activity import ResourceViewThrottle
from .models import DigitalResource

DATA = b"x" * 10000


class ResourceActivityTests(APITestCase):
    def setUp(self):
        cache.clear()
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        self.reader = get_user_model().objects.create_user("reader", "reader@example.org")
        self.book = DigitalResource.objects.create(
            created_by=self.reader, status="published", access_policy="public", file_type="pdf"
        )
        self.book.file_path.save("internal.pdf", ContentFile(DATA))
        self.view_url = reverse("resource-record-view", args=[self.book.pk])
        self.client.force_authenticate(self.reader)

    def view(self, key):
        return self.client.post(self.view_url, {}, format="json", headers={"Idempotency-Key": str(key)})

    def count(self, activity_type):
        return ResourceActivityLog.objects.filter(activity_type=activity_type).count()

    def test_view_is_counted_once_per_key(self):
        key = uuid.uuid4()
        self.assertEqual(self.view(key).status_code, 204)
        self.assertEqual(self.view(key).status_code, 204)
        self.assertEqual(self.count("VIEW_PAGE"), 1)
        self.view(uuid.uuid4())
        self.assertEqual(self.count("VIEW_PAGE"), 2)

    def test_guest_view_has_no_user(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.view(uuid.uuid4()).status_code, 204)
        self.assertIsNone(ResourceActivityLog.objects.get().user)

    def test_invalid_or_hidden_view_is_not_counted(self):
        response = self.view("not-a-uuid")
        self.assertEqual(response.status_code, 400)
        self.assertIn("idempotency_key", response.data["errors"])
        self.book.status = "draft"
        self.book.save()
        self.assertEqual(self.view(uuid.uuid4()).status_code, 404)
        self.assertEqual(ResourceActivityLog.objects.count(), 0)

    def test_view_requests_are_throttled(self):
        with patch.object(ResourceViewThrottle, "rate", "2/min"):
            for expected in (204, 204, 429):
                response = self.view(uuid.uuid4())
                self.assertEqual(response.status_code, expected)
        self.assertEqual(response.data["code"], "throttled")
        self.assertIn("Retry-After", response)

    def test_one_reading_session_is_one_start(self):
        start = self.client.post(reverse("resource-read", args=[self.book.pk]))
        self.assertEqual(self.count("READ_START"), 0)
        headers = {"X-Read-Ticket": start.data["read_ticket"], "Range": "bytes=0-3"}
        for _ in range(3):
            self.assertEqual(self.client.get(start.data["content_url"], headers=headers).status_code, 206)
        self.assertEqual(self.count("READ_START"), 1)

    def test_download_is_counted_only_after_all_bytes_are_sent(self):
        link = self.client.post(reverse("resource-download-link", args=[self.book.pk])).data["download_url"]
        self.assertEqual(self.count("DOWNLOAD"), 0)
        response = self.client.get(link)
        chunks = iter(response.streaming_content)
        first = next(chunks)
        self.assertEqual(self.count("DOWNLOAD"), 0)
        self.assertEqual(first + b"".join(chunks), DATA)
        self.assertEqual(self.count("DOWNLOAD"), 1)
        self.assertEqual(b"".join(self.client.get(link).streaming_content), DATA)
        self.assertEqual(self.count("DOWNLOAD"), 1)
