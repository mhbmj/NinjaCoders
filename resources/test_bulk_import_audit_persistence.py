
import io
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse

from openpyxl import Workbook
from rest_framework.test import APITestCase

from access.tests import make_user
from audit.models import AuditLog
from .models import DigitalResource


class BulkImportAuditPersistenceTests(APITestCase):
    PDF_CONTENT = (
        b"%PDF-1.4\n"
        b"1 0 obj\n"
        b"<< /Type /Catalog >>\n"
        b"endobj\n"
        b"%%EOF\n"
    )

    def setUp(self):
        self.user = make_user(
            "bulk_audit_persistence_librarian",
            "LIBRARIAN",
        )

        self.client.force_authenticate(user=self.user)
        self.url = reverse("resource-bulk-import")

    def make_pdf(self, filename):
        return SimpleUploadedFile(
            filename,
            self.PDF_CONTENT,
            content_type="application/pdf",
        )

    @staticmethod
    def make_xlsx(title, filename):
        workbook = Workbook()
        sheet = workbook.active

        sheet.append(["title", "file_name", "language"])
        sheet.append([title, filename, "fa"])

        output = io.BytesIO()
        workbook.save(output)
        workbook.close()

        return SimpleUploadedFile(
            "manifest.xlsx",
            output.getvalue(),
            content_type=(
                "application/vnd.openxmlformats-officedocument."
                "spreadsheetml.sheet"
            ),
        )

    def test_bulk_import_persists_audit_log(self):
        response = self.client.post(
            self.url,
            {
                "manifest": self.make_xlsx(
                    "Persisted Audit Book",
                    "persisted-audit.pdf",
                ),
                "files": [
                    self.make_pdf("persisted-audit.pdf"),
                ],
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["created"], 1)

        resource = DigitalResource.objects.get(
            title="Persisted Audit Book"
        )

        audit_entry = AuditLog.objects.get(
            action_type="resource.created",
            target_entity=resource._meta.db_table,
            target_id=resource.pk,
            actor=self.user,
        )

        self.assertEqual(
            audit_entry.target_entity,
            resource._meta.db_table,
        )
        self.assertEqual(audit_entry.target_id, resource.pk)
        self.assertEqual(audit_entry.actor, self.user)

    @patch(
        "audit.models.AuditLog.objects.create",
        side_effect=RuntimeError("Audit database failure"),
    )
    def test_audit_database_failure_rolls_back_imported_resource(
        self,
        mocked_create,
    ):
        response = self.client.post(
            self.url,
            {
                "manifest": self.make_xlsx(
                    "Audit Rollback Book",
                    "audit-rollback.pdf",
                ),
                "files": [
                    self.make_pdf("audit-rollback.pdf"),
                ],
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["created"], 0)
        self.assertEqual(response.data["summary"]["rejected"], 1)

        self.assertFalse(
            DigitalResource.objects.filter(
                title="Audit Rollback Book"
            ).exists()
        )

        self.assertFalse(
            AuditLog.objects.filter(
                action_type="resource.created",
            ).exists()
        )

        mocked_create.assert_called_once()
