import tempfile
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import DigitalResource
from .reading import ReadContentThrottle, ReadStartThrottle


class ReadingThrottleTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        users = get_user_model().objects
        self.reader = users.create_user("reader", "reader@example.org")
        self.other = users.create_user("other", "other@example.org")
        book = DigitalResource.objects.create(
            created_by=self.reader, status="published", access_policy="public", file_type="pdf"
        )
        book.file_path.save("internal.pdf", ContentFile(b"0123456789"))
        self.start_url = reverse("resource-read", args=[book.pk])
        self.client.force_authenticate(self.reader)

    def assert_throttled(self, response):
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.data["code"], "throttled")
        self.assertIn("Retry-After", response)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_start_is_limited_per_user(self):
        with patch.object(ReadStartThrottle, "rate", "2/min"):
            for _ in range(2):
                self.assertEqual(self.client.post(self.start_url).status_code, 200)
            self.assert_throttled(self.client.post(self.start_url))
            self.client.force_authenticate(self.other)
            self.assertEqual(self.client.post(self.start_url).status_code, 200)

    def test_chunks_are_limited(self):
        start = self.client.post(self.start_url)
        headers = {"X-Read-Ticket": start.data["read_ticket"], "Range": "bytes=0-3"}
        with patch.object(ReadContentThrottle, "rate", "2/min"):
            for _ in range(2):
                self.assertEqual(self.client.get(start.data["content_url"], headers=headers).status_code, 206)
            self.assert_throttled(self.client.get(start.data["content_url"], headers=headers))
