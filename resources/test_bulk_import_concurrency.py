
import threading
from concurrent.futures import ThreadPoolExecutor

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import close_old_connections
from django.test import TransactionTestCase
from django.urls import reverse
from unittest.mock import patch

from rest_framework.test import APIClient

from access.tests import make_user
from .models import DigitalResource, ResourceImportBatch
from . import bulk_import_views


class BulkImportConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    PDF_CONTENT = (
        b"%PDF-1.4\n"
        b"1 0 obj\n"
        b"<< /Type /Catalog >>\n"
        b"endobj\n"
        b"%%EOF\n"
    )

    MANIFEST_CONTENT = (
        b"title,file_name,language\n"
        b"Concurrent Import Book,concurrent-book.pdf,fa\n"
    )

    def setUp(self):
        self.user = make_user(
            "bulk_concurrency_librarian",
            "LIBRARIAN",
        )
        self.url = reverse("resource-bulk-import")

    def make_client(self):
        client = APIClient()
        client.force_authenticate(user=self.user)
        return client

    def make_payload(self):
        return {
            "manifest": SimpleUploadedFile(
                "manifest.csv",
                self.MANIFEST_CONTENT,
                content_type="text/csv",
            ),
            "files": [
                SimpleUploadedFile(
                    "concurrent-book.pdf",
                    self.PDF_CONTENT,
                    content_type="application/pdf",
                )
            ],
        }

    def send_import_request(self):
        close_old_connections()

        try:
            client = self.make_client()

            return client.post(
                self.url,
                self.make_payload(),
                format="multipart",
            )
        finally:
            close_old_connections()

    def test_concurrent_identical_requests_create_only_one_batch(self):
        first_request_started = threading.Event()
        allow_first_request_to_continue = threading.Event()

        original_process_row = bulk_import_views._process_row

        def blocking_process_row(*args, **kwargs):
            first_request_started.set()

            if not allow_first_request_to_continue.wait(timeout=30):
                raise TimeoutError(
                    "Timed out waiting to continue the first import."
                )

            return original_process_row(*args, **kwargs)

        with patch(
            "resources.bulk_import_views._process_row",
            side_effect=blocking_process_row,
        ):
            with ThreadPoolExecutor(max_workers=2) as executor:
                first_future = executor.submit(
                    self.send_import_request
                )

                try:
                    self.assertTrue(
                        first_request_started.wait(timeout=15),
                        "The first request did not reach row processing.",
                    )

                    second_response = self.send_import_request()

                    self.assertEqual(
                        second_response.status_code,
                        409,
                        second_response.data,
                    )

                    self.assertIn(
                        "batch_id",
                        second_response.data,
                    )

                finally:
                    allow_first_request_to_continue.set()

                first_response = first_future.result(timeout=45)

        self.assertEqual(
            first_response.status_code,
            200,
            first_response.data,
        )

        self.assertEqual(
            first_response.data["summary"]["created"],
            1,
        )

        self.assertEqual(
            ResourceImportBatch.objects.filter(
                created_by=self.user,
            ).count(),
            1,
        )

        self.assertEqual(
            DigitalResource.objects.filter(
                title="Concurrent Import Book",
            ).count(),
            1,
        )

        batch = ResourceImportBatch.objects.get(
            created_by=self.user,
        )

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.COMPLETED,
        )

        self.assertEqual(
            batch.result["summary"]["created"],
            1,
        )
