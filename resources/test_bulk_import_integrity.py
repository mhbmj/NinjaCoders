
import io
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse

from openpyxl import Workbook

from rest_framework.test import APITestCase

from access.tests import make_user
from .models import DigitalResource


class BulkImportIntegrityTests(APITestCase):
    PDF_CONTENT = (
        b"%PDF-1.4\n"
        b"1 0 obj\n"
        b"<< /Type /Catalog >>\n"
        b"endobj\n"
        b"%%EOF\n"
    )

    def setUp(self):
        self.user = make_user(
            "bulk_integrity_librarian",
            "LIBRARIAN",
        )

        self.client.force_authenticate(user=self.user)
        self.url = reverse("resource-bulk-import")

    def make_pdf(self, filename="integrity-book.pdf"):
        return SimpleUploadedFile(
            filename,
            self.PDF_CONTENT,
            content_type="application/pdf",
        )

    @staticmethod
    def make_xlsx(rows):
        workbook = Workbook()
        sheet = workbook.active

        headers = [
            "title",
            "file_name",
            "language",
        ]

        sheet.append(headers)

        for row in rows:
            sheet.append([
                row.get("title", ""),
                row.get("file_name", ""),
                row.get("language", ""),
            ])

        output = io.BytesIO()
        workbook.save(output)
        workbook.close()

        return output.getvalue()

    def make_manifest(self, content):
        return SimpleUploadedFile(
            "manifest.xlsx",
            content,
            content_type=(
                "application/vnd.openxmlformats-officedocument."
                "spreadsheetml.sheet"
            ),
        )

    def test_xlsx_manifest_creates_resource(self):
        content = self.make_xlsx([
            {
                "title": "XLSX Integrity Book",
                "file_name": "integrity-book.pdf",
                "language": "fa",
            },
        ])

        response = self.client.post(
            self.url,
            {
                "manifest": self.make_manifest(content),
                "files": [self.make_pdf()],
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["total"], 1)
        self.assertEqual(response.data["summary"]["created"], 1)
        self.assertEqual(response.data["summary"]["rejected"], 0)

        self.assertTrue(
            DigitalResource.objects.filter(
                title="XLSX Integrity Book",
                status=DigitalResource.Status.DRAFT,
            ).exists()
        )

    @patch("resources.bulk_import_views.record_action")
    def test_created_resource_is_logged_in_audit(self, mocked_record_action):
        content = self.make_xlsx([
            {
                "title": "Audit Integrity Book",
                "file_name": "integrity-book.pdf",
                "language": "fa",
            },
        ])

        response = self.client.post(
            self.url,
            {
                "manifest": self.make_manifest(content),
                "files": [self.make_pdf()],
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["created"], 1)

        resource = DigitalResource.objects.get(
            title="Audit Integrity Book"
        )

        mocked_record_action.assert_called_once_with(
            self.user,
            "resource.created",
            resource,
        )

    @patch(
        "resources.bulk_import_views.record_action",
        side_effect=RuntimeError("Audit storage failure"),
    )
    def test_audit_failure_rolls_back_resource_creation(
        self,
        mocked_record_action,
    ):
        content = self.make_xlsx([
            {
                "title": "Audit Failure Book",
                "file_name": "integrity-book.pdf",
                "language": "fa",
            },
        ])

        response = self.client.post(
            self.url,
            {
                "manifest": self.make_manifest(content),
                "files": [self.make_pdf()],
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["created"], 0)
        self.assertEqual(response.data["summary"]["rejected"], 1)

        self.assertFalse(
            DigitalResource.objects.filter(
                title="Audit Failure Book"
            ).exists()
        )

        mocked_record_action.assert_called_once()
