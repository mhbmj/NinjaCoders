import tempfile
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase, APITransactionTestCase

from access.tests import make_user
from audit.models import AuditLog, ResourceActivityLog
from .models import DigitalResource


class PermanentDeleteTests(APITransactionTestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=root))
        self.admin = make_user("resource_admin", "ADMIN")
        self.client.force_authenticate(self.admin)
        self.book = DigitalResource.objects.create(created_by=self.admin, title="Example", status="archived")
        self.book.file_path.save("book.pdf", ContentFile(b"document"))
        self.book.cover_image.save("cover.jpg", ContentFile(b"cover"))
        self.files = [Path(field.path) for field in (self.book.file_path, self.book.cover_image)]
        self.url = reverse("resource-permanent-delete", args=[self.book.pk])
        self.payload = {"version": self.book.version, "confirm": True}

    def remove(self, **overrides):
        return self.client.delete(self.url, {**self.payload, **overrides}, format="json")

    def assert_preserved(self):
        self.book.refresh_from_db()
        self.assertTrue(all(path.exists() for path in self.files))
        self.assertFalse(AuditLog.objects.exists())

    def test_only_admin_can_permanently_delete(self):
        for role in ("LIBRARIAN", "MEMBER", "RESEARCHER"):
            self.client.force_authenticate(make_user(role.lower(), role))
            self.assertEqual(self.remove().status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.remove().status_code, 401)
        self.assert_preserved()

    def test_confirmation_and_version_are_required(self):
        self.assertEqual(self.remove(confirm=False).data["code"], "confirmation_required")
        self.assertEqual(self.remove(confirm="true").status_code, 400)
        self.assertEqual(self.remove(version=None).status_code, 400)
        self.assertEqual(self.remove(version=2).status_code, 409)
        self.assert_preserved()

    def test_removes_files_and_keeps_audit(self):
        self.assertEqual(self.remove().status_code, 204)
        self.assertFalse(DigitalResource.objects.filter(pk=self.book.pk).exists())
        self.assertFalse(any(path.exists() for path in self.files))
        event = AuditLog.objects.get(action_type="resource.deleted")
        self.assertEqual((event.actor, event.target_id), (self.admin, self.book.pk))
        self.assertEqual(self.remove().status_code, 404)

    def test_audit_failure_keeps_files_and_record(self):
        with patch("resources.views.record_action", side_effect=RuntimeError), self.assertRaises(RuntimeError):
            self.remove()
        self.assert_preserved()

    def test_storage_failure_is_reported_in_audit_and_response(self):
        # Use a real commit so the response reflects the storage callback.
        with patch.object(self.book.file_path.storage, "delete", side_effect=PermissionError), \
                self.assertLogs("resources.views", level="ERROR"):
            result = self.remove()
        self.assertEqual(result.data["code"], "cleanup_failed")
        self.assertEqual(AuditLog.objects.get(action_type="resource.deleted").result, "success")
        self.assertEqual(AuditLog.objects.get(action_type="resource.cleanup_failed").result, "failure")

    def test_shared_file_is_preserved(self):
        DigitalResource.objects.create(created_by=self.admin, file_path=self.book.file_path.name)
        self.assertEqual(self.remove().status_code, 204)
        self.assertTrue(self.files[0].exists())
        self.assertFalse(self.files[1].exists())

    def test_activity_blocks_deletion_and_rolls_back_audit(self):
        ResourceActivityLog.objects.create(resource=self.book, event_id=uuid4(), activity_type="VIEW_PAGE")
        response = self.remove()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "resource_protected")
        self.assert_preserved()
        self.assertEqual(ResourceActivityLog.objects.count(), 1)


class PublicationCalendarTests(APITestCase):
    def setUp(self):
        self.editor = make_user("catalog_editor", "LIBRARIAN")
        self.client.force_authenticate(self.editor)
        self.url = reverse("resource-list-create")

    def test_year_requires_calendar_on_create_or_draft(self):
        for url in (self.url, reverse("resource-draft-create")):
            for calendar in ({}, {"calendar_type": None}, {"calendar_type": ""}):
                response = self.client.post(url, {"publication_year": 1402, **calendar}, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn("calendar_type", response.data["errors"])
        self.assertFalse(DigitalResource.objects.exists())

    def test_jalali_search_and_partial_changes(self):
        result = self.client.post(self.url, {
            "publication_year": 1402, "calendar_type": "jalali",
        }, format="multipart")
        self.assertEqual(result.status_code, 201, result.data)
        url = reverse("resource-detail", args=[result.data["id"]])
        for calendar, expected in (("jalali", 1), ("gregorian", 0)):
            page = self.client.get(self.url, {"calendar_type": calendar, "year_from": 1402, "year_to": 1402})
            self.assertEqual(page.data["count"], expected)
        response = self.client.patch(url, {"calendar_type": None, "version": 1}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("calendar_type", response.data["errors"])
        response = self.client.patch(url, {"publication_year": 1403, "version": 1}, format="json")
        self.assertEqual(response.data["calendar_type"], "jalali")
        response = self.client.patch(url, {"calendar_type": None, "publication_year": None, "version": 2}, format="json")
        self.assertEqual(response.status_code, 200)

    def test_legacy_draft_requires_calendar_before_publication(self):
        draft = DigitalResource.objects.create(created_by=self.editor, publication_year=1402)
        result = self.client.post(reverse("resource-publish", args=[draft.pk]), {"version": 1}, format="json")
        self.assertIn("calendar_type", result.data["errors"])
