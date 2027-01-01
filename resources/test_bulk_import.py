
import csv
import io

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from rest_framework.test import APITestCase

from access.tests import make_user
from .models import DigitalResource, ExtractedContent, ResourceImportBatch


class BulkImportResourcesTests(APITestCase):
    def setUp(self):
        self.librarian = make_user(
            "bulk_import_librarian",
            "LIBRARIAN",
        )
        self.client.force_authenticate(self.librarian)
        self.url = reverse("resource-bulk-import")

    @staticmethod
    def pdf_file(name="book.pdf", content=None):
        if content is None:
            content = (
                b"%PDF-1.4\n"
                b"1 0 obj\n"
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
    def manifest_file(rows, headers=None):
        if headers is None:
            headers = [
                "title",
                "file_name",
                "language",
            ]

        output = io.StringIO()
        writer = csv.DictWriter(
            output,
            fieldnames=headers,
        )
        writer.writeheader()
        writer.writerows(rows)

        return SimpleUploadedFile(
            "manifest.csv",
            output.getvalue().encode("utf-8"),
            content_type="text/csv",
        )

    def submit_import(self, rows, files):
        payload = {
            "manifest": self.manifest_file(rows),
            "files": files,
        }

        return self.client.post(
            self.url,
            payload,
            format="multipart",
        )

    def test_import_creates_resource_and_pending_extraction(self):
        response = self.submit_import(
            [
                {
                    "title": "Bulk Imported Book",
                    "file_name": "book.pdf",
                    "language": "fa",
                }
            ],
            [self.pdf_file()],
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["total"], 1)
        self.assertEqual(response.data["summary"]["created"], 1)
        self.assertEqual(response.data["summary"]["rejected"], 0)

        result = response.data["results"][0]

        self.assertEqual(result["status"], "created")
        self.assertTrue(
            DigitalResource.objects.filter(
                pk=result["resource_id"],
                title="Bulk Imported Book",
                status="draft",
            ).exists()
        )

        resource = DigitalResource.objects.get(
            pk=result["resource_id"]
        )

        extracted = ExtractedContent.objects.get(
            resource=resource
        )

        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertEqual(
            extracted.file_hash,
            resource.file_hash,
        )

    def test_invalid_row_does_not_stop_valid_rows(self):
        response = self.submit_import(
            [
                {
                    "title": "Invalid Row",
                    "file_name": "",
                    "language": "fa",
                },
                {
                    "title": "Valid Row",
                    "file_name": "valid.pdf",
                    "language": "fa",
                },
            ],
            [self.pdf_file("valid.pdf")],
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["total"], 2)
        self.assertEqual(response.data["summary"]["created"], 1)
        self.assertEqual(response.data["summary"]["rejected"], 1)

        results = response.data["results"]

        self.assertEqual(results[0]["status"], "rejected")
        self.assertEqual(results[1]["status"], "created")

        self.assertEqual(
            DigitalResource.objects.filter(
                title="Valid Row"
            ).count(),
            1,
        )

    def test_same_file_with_different_name_is_rejected(self):
        content = (
            b"%PDF-1.4\n"
            b"1 0 obj\n"
            b"<< /Type /Catalog >>\n"
            b"endobj\n"
            b"%%EOF\n"
        )

        first_response = self.submit_import(
            [
                {
                    "title": "First Book",
                    "file_name": "first.pdf",
                    "language": "fa",
                }
            ],
            [self.pdf_file("first.pdf", content)],
        )

        self.assertEqual(first_response.status_code, 200)
        self.assertEqual(first_response.data["summary"]["created"], 1)

        second_response = self.submit_import(
            [
                {
                    "title": "Second Book",
                    "file_name": "renamed.pdf",
                    "language": "fa",
                }
            ],
            [self.pdf_file("renamed.pdf", content)],
        )

        self.assertEqual(second_response.status_code, 200)
        self.assertEqual(second_response.data["summary"]["created"], 0)
        self.assertEqual(second_response.data["summary"]["rejected"], 1)

        self.assertEqual(
            DigitalResource.objects.filter(
                file_hash=DigitalResource.objects.get(
                    title="First Book"
                ).file_hash
            ).count(),
            1,
        )

    def test_similar_title_is_reported_as_warning(self):
        DigitalResource.objects.create(
            created_by=self.librarian,
            title="The Same Book",
            status="draft",
        )

        response = self.submit_import(
            [
                {
                    "title": "The Same Book",
                    "file_name": "different.pdf",
                    "language": "fa",
                }
            ],
            [self.pdf_file("different.pdf")],
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["created"], 1)
        self.assertEqual(
            response.data["summary"]["with_warnings"],
            1,
        )

        result = response.data["results"][0]

        self.assertEqual(result["status"], "created")
        self.assertIn("title", result["warnings"])

    def test_resubmitting_same_batch_does_not_create_duplicates(self):
        rows = [
            {
                "title": "Idempotent Book",
                "file_name": "same.pdf",
                "language": "fa",
            }
        ]

        first_response = self.submit_import(
            rows,
            [self.pdf_file("same.pdf")],
        )

        self.assertEqual(first_response.status_code, 200)
        self.assertEqual(first_response.data["summary"]["created"], 1)

        second_response = self.submit_import(
            rows,
            [self.pdf_file("same.pdf")],
        )

        self.assertEqual(second_response.status_code, 200)
        self.assertTrue(second_response.data["replayed"])
        self.assertEqual(
            second_response.data["summary"]["created"],
            1,
        )

        self.assertEqual(
            DigitalResource.objects.filter(
                title="Idempotent Book"
            ).count(),
            1,
        )

        self.assertEqual(
            ResourceImportBatch.objects.filter(
                created_by=self.librarian
            ).count(),
            1,
        )

    def test_manifest_without_rows_is_rejected(self):
        manifest = SimpleUploadedFile(
            "manifest.csv",
            b"title,file_name,language\n",
            content_type="text/csv",
        )

        response = self.client.post(
            self.url,
            {
                "manifest": manifest,
                "files": [self.pdf_file()],
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("manifest", response.data)
        self.assertEqual(DigitalResource.objects.count(), 0)
