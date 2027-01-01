
import hashlib
import tempfile
from unittest.mock import patch

from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIRequestFactory

from access.tests import make_user

from .models import DigitalResource
from .serializers import ResourceSerializer


PDF_CONTENT = (
    b"%PDF-1.4\n"
    + (b"PDF test content\n" * 30)
)


class ResourceStorageFailureTests(TestCase):
    def setUp(self):
        self.temp_media = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_media.cleanup)

        self.media_settings = override_settings(
            MEDIA_ROOT=self.temp_media.name
        )
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)

        self.user = make_user(
            "storage_failure_editor",
            "LIBRARIAN",
        )

        self.factory = APIRequestFactory()

        self.request = self.factory.post("/")
        self.request.user = self.user

        self.storage = DigitalResource._meta.get_field(
            "file_path"
        ).storage

    def make_upload(self, name="resource.pdf"):
        return SimpleUploadedFile(
            name,
            PDF_CONTENT,
            content_type="application/pdf",
        )

    def make_storage_fail_after_write(self):
        """
        Make storage write the file successfully and then raise an error.
        This simulates a failure after the file has reached storage.
        """
        original_save = self.storage.save
        written_names = []

        def save_then_fail(name, content, max_length=None):
            saved_name = original_save(
                name,
                content,
                max_length=max_length,
            )
            written_names.append(saved_name)

            raise OSError("Simulated storage failure after write.")

        return written_names, patch.object(
            self.storage,
            "save",
            side_effect=save_then_fail,
        )

    def test_create_removes_file_when_storage_fails_after_write(self):
        serializer = ResourceSerializer(
            data={
                "title": "Storage failure create test",
                "file_path": self.make_upload(),
            },
            context={
                "request": self.request,
            },
        )

        serializer.is_valid(raise_exception=True)

        written_names, storage_patch = (
            self.make_storage_fail_after_write()
        )

        with storage_patch:
            with self.assertRaises(OSError):
                serializer.save()

        self.assertEqual(
            DigitalResource.objects.count(),
            0,
        )

        self.assertEqual(len(written_names), 1)

        for name in written_names:
            self.assertFalse(
                self.storage.exists(name),
                f"Partial file was not removed: {name}",
            )

    def test_replacement_preserves_old_file_when_storage_fails(self):
        old_hash = hashlib.sha256(PDF_CONTENT).hexdigest()

        resource = DigitalResource.objects.create(
            title="Original resource",
            created_by=self.user,
            file_hash=old_hash,
            file_type="pdf",
            file_size=len(PDF_CONTENT),
            version=1,
        )

        resource.file_path.save(
            "original.pdf",
            ContentFile(PDF_CONTENT),
            save=True,
        )

        resource.refresh_from_db()

        old_file_name = resource.file_path.name
        old_file_hash = resource.file_hash
        old_file_size = resource.file_size
        old_version = resource.version

        replacement_content = (
            b"%PDF-1.4\n"
            + (b"Different replacement content\n" * 30)
        )

        replacement_upload = SimpleUploadedFile(
            "replacement.pdf",
            replacement_content,
            content_type="application/pdf",
        )

        serializer = ResourceSerializer(
            instance=resource,
            data={
                "file_path": replacement_upload,
            },
            partial=True,
            context={
                "request": self.request,
            },
        )

        serializer.is_valid(raise_exception=True)

        written_names, storage_patch = (
            self.make_storage_fail_after_write()
        )

        with storage_patch:
            with self.assertRaises(OSError):
                serializer.save()

        resource.refresh_from_db()

        self.assertEqual(
            resource.file_path.name,
            old_file_name,
        )
        self.assertEqual(
            resource.file_hash,
            old_file_hash,
        )
        self.assertEqual(
            resource.file_size,
            old_file_size,
        )
        self.assertEqual(
            resource.version,
            old_version,
        )

        self.assertTrue(
            self.storage.exists(old_file_name),
            "The original file must remain in storage.",
        )

        self.assertEqual(len(written_names), 1)

        for name in written_names:
            self.assertFalse(
                self.storage.exists(name),
                f"Partial replacement file was not removed: {name}",
            )

    def test_successful_file_save_still_sets_file_metadata(self):
        serializer = ResourceSerializer(
            data={
                "title": "Successful storage test",
                "file_path": self.make_upload(),
            },
            context={
                "request": self.request,
            },
        )

        serializer.is_valid(raise_exception=True)

        resource = serializer.save()

        resource.refresh_from_db()

        self.assertTrue(resource.file_path.name)
        self.assertTrue(
            self.storage.exists(resource.file_path.name)
        )
        self.assertEqual(resource.file_type, "pdf")
        self.assertEqual(resource.file_size, len(PDF_CONTENT))
        self.assertEqual(
            resource.file_hash,
            hashlib.sha256(PDF_CONTENT).hexdigest(),
        )
