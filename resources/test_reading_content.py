import tempfile
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import signing
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from access.models import CustomPermission
from .models import DigitalResource

DATA = b"0123456789"


class ReadContentTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        users = get_user_model().objects
        self.reader = users.create_user("reader", "reader@example.org")
        self.other = users.create_user("other", "other@example.org")
        self.book = self.make_book(DATA)
        self.metadata = self.grant("view_metadata")
        self.permission = self.grant("online_read")
        self.url = reverse("resource-read-content", args=[self.book.pk])
        self.client.force_authenticate(self.reader)

    def make_book(self, data):
        book = DigitalResource.objects.create(
            created_by=self.other, status="published", access_policy="confidential", file_type="pdf"
        )
        book.file_path.save("internal.pdf", ContentFile(data))
        return book

    def grant(self, operation, book=None):
        return CustomPermission.objects.create(
            user=self.reader, resource=book or self.book, permission_type=operation
        )

    def start(self, book=None):
        response = self.client.post(reverse("resource-read", args=[(book or self.book).pk]))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["content_url"].endswith("/read/content/"))
        return response.data["read_ticket"]

    def get(self, ticket, byte_range="bytes=0-3", url=None):
        headers = {}
        if ticket is not None:
            headers["X-Read-Ticket"] = ticket
        if byte_range is not None:
            headers["Range"] = byte_range
        return self.client.get(url or self.url, headers=headers)

    def assert_error(self, response, status, code):
        self.assertEqual(response.status_code, status, response.content)
        self.assertEqual(response.data["code"], code)
        self.assertIn("no-store", response["Cache-Control"])

    def test_returns_only_requested_bytes(self):
        response = self.get(self.start(), "bytes=2-5")
        self.assertEqual(response.status_code, 206)
        self.assertEqual(response.content, b"2345")
        self.assertEqual(response["Content-Range"], "bytes 2-5/10")
        self.assertEqual(response["Content-Length"], "4")
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertEqual(response["Content-Disposition"], "inline")
        self.assertIn("no-store", response["Cache-Control"])
        self.assertIn("X-Read-Ticket", response["Vary"])

    def test_end_past_file_is_shortened(self):
        response = self.get(self.start(), "bytes=9-100")
        self.assertEqual(response.content, b"9")
        self.assertEqual(response["Content-Range"], "bytes 9-9/10")

    def test_bad_ranges(self):
        ticket = self.start()
        self.assert_error(self.get(ticket, None), 400, "range_required")
        for value in ("bytes=0-", "bytes=-3", "bytes=0-1,3-4", "bytes=5-2", "items=0-1"):
            self.assert_error(self.get(ticket, value), 400, "invalid_range")
        response = self.get(ticket, "bytes=10-20")
        self.assert_error(response, 416, "range_not_satisfiable")
        self.assertEqual(response["Content-Range"], "bytes */10")

    def test_range_larger_than_limit(self):
        book = self.make_book(b"a" * 262145)
        self.grant("online_read", book)
        url = reverse("resource-read-content", args=[book.pk])
        response = self.get(self.start(book), "bytes=0-262144", url)
        self.assert_error(response, 400, "range_too_large")

    def test_missing_invalid_and_expired_ticket(self):
        self.assert_error(self.get(None), 400, "invalid_read_ticket")
        self.assert_error(self.get("wrong"), 400, "invalid_read_ticket")
        download_token = signing.dumps([self.reader.pk, self.book.pk, 1], salt="resources.private-download.v1")
        self.assert_error(self.get(download_token), 400, "invalid_read_ticket")
        import time
        now = time.time()
        with patch("django.core.signing.time.time", return_value=now - 3601):
            ticket = self.start()
        self.assert_error(self.get(ticket), 410, "read_ticket_expired")

    def test_ticket_belongs_to_one_user_and_resource(self):
        ticket = self.start()
        other_url = reverse("resource-read-content", args=[self.make_book(DATA + b"x").pk])
        self.assert_error(self.get(ticket, url=other_url), 403, "permission_denied")
        self.client.force_authenticate(self.other)
        self.assert_error(self.get(ticket), 403, "permission_denied")
        self.client.force_authenticate(None)
        self.assertEqual(self.get(ticket).status_code, 401)

    def test_revoked_permission_stops_next_chunk(self):
        ticket = self.start()
        self.assertEqual(self.get(ticket).status_code, 206)
        self.permission.revoked_at = timezone.now()
        self.permission.save()
        self.assert_error(self.get(ticket), 403, "permission_required")
        self.metadata.revoked_at = timezone.now()
        self.metadata.save()
        self.assert_error(self.get(ticket), 404, "not_found")

    def test_new_version_and_archive_stop_next_chunk(self):
        ticket = self.start()
        self.book.version += 1
        self.book.save()
        self.assert_error(self.get(ticket), 410, "stale_link")
        self.book.status = "archived"
        self.book.save()
        self.assert_error(self.get(ticket), 404, "not_found")
