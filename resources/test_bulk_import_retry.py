
import csv
import io
from datetime import timedelta
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.utils import timezone

from rest_framework.test import APITestCase

from access.tests import make_user
from resources.models import DigitalResource, ResourceImportBatch


class BulkImportRetryTests(APITestCase):
    def setUp(self):
        self.librarian = make_user(
            "bulk_import_retry_librarian",
            "LIBRARIAN",
        )
        self.client.force_authenticate(self.librarian)
        self.url = reverse("resource-bulk-import")

    @staticmethod
    def pdf_file(name):
        # Keep each attachment's content unique for hash validation.
        content = (
            b"%PDF-1.4\n"
            + f"% Attachment: {name}\n".encode("utf-8")
            + b"1 0 obj\n"
            b"<< /Type /Catalog >>\n"
            b"endobj\n"
            b"%%EOF\n"
        )

        return SimpleUploadedFile(
            name,
            content,
            content_type="application/pdf",
        )

    @staticmethod
    def manifest_file(rows):
        output = io.StringIO()
        writer = csv.DictWriter(
            output,
            fieldnames=["title", "file_name", "language"],
        )
        writer.writeheader()
        writer.writerows(rows)

        return SimpleUploadedFile(
            "manifest.csv",
            output.getvalue().encode("utf-8"),
            content_type="text/csv",
        )

    def submit(self, rows):
        return self.client.post(
            self.url,
            {
                "manifest": self.manifest_file(rows),
                "files": [
                    self.pdf_file("first.pdf"),
                    self.pdf_file("second.pdf"),
                ],
            },
            format="multipart",
        )

    def test_retry_does_not_recreate_successful_rows(self):
        rows = [
            {
                "title": "Retry First Book",
                "file_name": "first.pdf",
                "language": "fa",
            },
            {
                "title": "Retry Second Book",
                "file_name": "second.pdf",
                "language": "fa",
            },
        ]

        from resources import bulk_import_views

        original_process_row = bulk_import_views._process_row
        call_count = {"value": 0}

        def process_then_interrupt(*args, **kwargs):
            result = original_process_row(*args, **kwargs)
            call_count["value"] += 1

            if call_count["value"] == 1:
                raise RuntimeError("Simulated process interruption")

            return result

        with patch(
            "resources.bulk_import_views._process_row",
            side_effect=process_then_interrupt,
        ):
            first_response = self.submit(rows)

        self.assertEqual(first_response.status_code, 500)

        batch = ResourceImportBatch.objects.get(
            created_by=self.librarian,
        )

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.FAILED,
        )

        saved_rows = batch.result["row_results"]

        self.assertEqual(saved_rows["2"]["status"], "created")

        first_resource_id = saved_rows["2"]["resource_id"]

        self.assertTrue(
            DigitalResource.objects.filter(
                pk=first_resource_id,
            ).exists()
        )

        retry_response = self.submit(rows)

        self.assertEqual(retry_response.status_code, 200)
        self.assertTrue(retry_response.data["replayed"])
        self.assertEqual(retry_response.data["summary"]["created"], 2)
        self.assertEqual(retry_response.data["summary"]["rejected"], 0)

        self.assertEqual(
            DigitalResource.objects.filter(
                title="Retry First Book",
            ).count(),
            1,
        )

        self.assertEqual(
            DigitalResource.objects.filter(
                title="Retry Second Book",
            ).count(),
            1,
        )

        batch.refresh_from_db()

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.COMPLETED,
        )

        self.assertEqual(
            batch.result["row_results"]["2"]["resource_id"],
            first_resource_id,
        )

    def test_retry_reprocesses_rejected_rows(self):
        rows = [
            {
                "title": "Retry Rejected First",
                "file_name": "",
                "language": "fa",
            },
            {
                "title": "Retry Rejected Second",
                "file_name": "second.pdf",
                "language": "fa",
            },
        ]

        from resources import bulk_import_views

        original_process_row = bulk_import_views._process_row
        first_call = {"value": True}

        def process_then_interrupt(*args, **kwargs):
            result = original_process_row(*args, **kwargs)

            if first_call["value"]:
                first_call["value"] = False
                raise RuntimeError("Simulated process interruption")

            return result

        with patch(
            "resources.bulk_import_views._process_row",
            side_effect=process_then_interrupt,
        ):
            first_response = self.submit(rows)

        self.assertEqual(first_response.status_code, 500)

        batch = ResourceImportBatch.objects.get(
            created_by=self.librarian,
        )

        self.assertEqual(
            batch.result["row_results"]["2"]["status"],
            "rejected",
        )

        processed_rows = []

        def track_retry(*args, **kwargs):
            # _process_row arguments: request, row, file_mapping, row_number, batch_id.
            processed_rows.append(args[3])
            return original_process_row(*args, **kwargs)

        with patch(
            "resources.bulk_import_views._process_row",
            side_effect=track_retry,
        ):
            retry_response = self.submit(rows)

        self.assertEqual(retry_response.status_code, 200)

        self.assertEqual(processed_rows, [2, 3])

        self.assertEqual(
            retry_response.data["summary"]["created"],
            1,
        )

        self.assertEqual(
            retry_response.data["summary"]["rejected"],
            1,
        )

        self.assertEqual(
            DigitalResource.objects.filter(
                title="Retry Rejected Second",
            ).count(),
            1,
        )

    def test_recovery_preserves_saved_row_results(self):
        batch = ResourceImportBatch.objects.create(
            created_by=self.librarian,
            fingerprint="recovery-preserve-row-results",
            status=ResourceImportBatch.Status.PROCESSING,
            result={
                "row_results": {
                    "2": {
                        "row": 2,
                        "status": "created",
                        "resource_id": 123,
                        "title": "Previously Created",
                        "warnings": [],
                    }
                },
                "results": [
                    {
                        "row": 2,
                        "status": "created",
                        "resource_id": 123,
                        "title": "Previously Created",
                        "warnings": [],
                    }
                ],
            },
        )

        old_time = timezone.now() - timedelta(hours=2)

        ResourceImportBatch.objects.filter(pk=batch.pk).update(
            updated_at=old_time,
        )

        from django.core.management import call_command

        call_command(
            "recover_resource_import_batches",
            minutes=30,
        )

        batch.refresh_from_db()

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.FAILED,
        )

        self.assertEqual(
            batch.result["row_results"]["2"]["resource_id"],
            123,
        )

        self.assertEqual(
            batch.result["row_results"]["2"]["status"],
            "created",
        )
