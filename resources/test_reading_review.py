import tempfile
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import DigitalResource


class ReadingReviewTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        users = get_user_model().objects
        self.reader = users.create_user("reader", "reader@example.org")
        self.book = DigitalResource.objects.create(
            created_by=self.reader, status="published", access_policy="public", file_type="pdf"
        )
        self.book.file_path.save("internal.pdf", ContentFile(b"0123456789"))
        self.start_url = reverse("resource-read", args=[self.book.pk])
        self.content_url = reverse("resource-read-content", args=[self.book.pk])
        self.client.force_authenticate(self.reader)

    def start(self, body=None):
        if body is None:
            return self.client.post(self.start_url)
        return self.client.generic("POST", self.start_url, body, content_type="application/json")

    def chunk(self, ticket):
        return self.client.get(self.content_url, headers={"X-Read-Ticket": ticket, "Range": "bytes=0-3"})

    def assert_private(self, response, status):
        self.assertEqual(response.status_code, status)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_empty_body_or_empty_object_is_accepted(self):
        for body in (None, "", "{}", " { } "):
            self.assert_private(self.start(body), 200)

    def test_any_other_body_is_rejected(self):
        for body in ("[]", "null", "0", "false", '""', '{"user": 1}', "[1]", "not json"):
            response = self.start(body)
            self.assert_private(response, 400)
            self.assertEqual(response.data["code"], "invalid_request", body)

    def test_missing_file_and_storage_failure_are_different(self):
        ticket = self.start().data["read_ticket"]
        for error, status, code in (
            (FileNotFoundError, 404, "not_found"),
            (PermissionError, 503, "storage_unavailable"),
        ):
            with patch.object(FileSystemStorage, "size", side_effect=error):
                for response in (self.start(), self.chunk(ticket)):
                    self.assert_private(response, status)
                    self.assertEqual(response.data["code"], code)

    def test_failure_while_reading_bytes(self):
        ticket = self.start().data["read_ticket"]
        for error, status in ((FileNotFoundError, 404), (PermissionError, 503)):
            with patch.object(FileSystemStorage, "open", side_effect=error):
                self.assert_private(self.chunk(ticket), status)

    def test_authentication_errors_are_not_cached(self):
        self.client.force_authenticate(None)
        for headers in ({}, {"Authorization": "Bearer wrong"}):
            self.assert_private(self.client.post(self.start_url, headers=headers), 401)
            self.assert_private(self.client.get(self.content_url, headers=headers), 401)

    def test_forbidden_and_method_errors_are_not_cached(self):
        self.book.access_policy = "members"
        self.book.save()
        self.assert_private(self.start(), 403)
        self.assert_private(self.client.get(self.start_url), 405)
