
import tempfile
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse

from rest_framework.test import APITestCase

from audit.models import AuditLog
from resources.models import DigitalResource, Category, Publisher
from resources.services import calculate_file_hash


User = get_user_model()


def create_valid_pdf():
    return b"%PDF-1.4\n" + (b"PDF test content\n" * 30)


def create_valid_png():
    image = Image.new("RGB", (20, 20), color="blue")
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def get_stored_files(root):
    return {
        str(path.relative_to(root)).replace("\\", "/")
        for path in Path(root).rglob("*")
        if path.is_file()
    }


class ResourceAuditLogTests(APITestCase):

    def setUp(self):
        self.librarian = User.objects.create_user(
            username="audit_librarian",
            email="audit_librarian@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.category = Category.objects.create(
            name="Audit Category",
            slug="audit-category",
        )

        self.publisher = Publisher.objects.create(
            name="Audit Publisher",
        )

        self.resource = self.create_resource(
            title="Audit Test Resource",
            status=DigitalResource.Status.DRAFT,
        )

        self.client.force_authenticate(user=self.librarian)

    def create_resource(self, title, status):
        return DigitalResource.objects.create(
            title=title,
            publisher=self.publisher,
            category=self.category,
            publication_year=2024,
            calendar_type="gregorian",
            language="en",
            file_path=f"resources/{title.replace(' ', '_')}.pdf",
            file_type=DigitalResource.FileType.PDF,
            file_size=100,
            file_hash="a" * 64,
            status=status,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.librarian,
        )

    def attach_valid_file(self, resource):
        content = create_valid_pdf()

        uploaded_file = SimpleUploadedFile(
            "audit_publish_test.pdf",
            content,
            content_type="application/pdf",
        )

        resource.file_hash = calculate_file_hash(uploaded_file)
        resource.file_type = DigitalResource.FileType.PDF
        resource.file_size = len(content)

        resource.file_path.save(
            "audit_publish_test.pdf",
            ContentFile(content),
            save=False,
        )

        resource.save()

    def assert_audit_event(self, resource, action_type):
        event = AuditLog.objects.get(
            actor=self.librarian,
            action_type=action_type,
            target_entity=resource._meta.db_table,
            target_id=resource.pk,
        )

        self.assertEqual(event.result, "success")
        return event

    def test_replacement_records_original_version_and_editor_only_for_existing_files(self):
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            self.resource.file_path = None
            self.resource.file_hash = None
            self.resource.save()
            url = reverse("resource-detail", args=[self.resource.pk])

            def update(**fields):
                with self.captureOnCommitCallbacks(execute=True):
                    response = self.client.patch(url, {
                        "version": self.resource.version, **fields,
                    }, format="multipart")
                self.assertEqual(response.status_code, 200, response.data)
                self.resource.refresh_from_db()

            update(file_path=SimpleUploadedFile("first.pdf", create_valid_pdf()))
            update(title="Edited metadata")
            update(cover_image=SimpleUploadedFile("cover.png", create_valid_png()))
            self.assertFalse(AuditLog.objects.exists())
            previous = self.resource.version
            update(file_path=SimpleUploadedFile("second.pdf", create_valid_pdf() + b"new"))
            event = self.assert_audit_event(self.resource, "resource.file_replaced")
            self.assertEqual(event.previous_version, previous)
            self.assertEqual(self.resource.version, previous + 1)
            self.assertIsNotNone(event.created_at)
            self.librarian.username = "renamed"
            self.librarian.save(update_fields=["username"])
            event.refresh_from_db()
            self.assertEqual(event.actor_username, "audit_librarian")

    def test_failed_replacement_audit_preserves_original_and_removes_upload(self):
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            self.attach_valid_file(self.resource)
            before = get_stored_files(root)
            version = self.resource.version
            upload = SimpleUploadedFile("new.pdf", create_valid_pdf() + b"new")
            with patch("resources.views.record_action", side_effect=RuntimeError), self.assertRaises(RuntimeError):
                self.client.patch(reverse("resource-detail", args=[self.resource.pk]), {
                    "version": version, "file_path": upload,
                }, format="multipart")
            self.resource.refresh_from_db()
            self.assertEqual(self.resource.version, version)
            self.assertEqual(get_stored_files(root), before)
            self.assertFalse(AuditLog.objects.exists())

    def test_publishing_resource_creates_audit_event(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                self.attach_valid_file(self.resource)

                url = reverse(
                    "resource-publish",
                    kwargs={"pk": self.resource.pk},
                )

                response = self.client.post(url, {"version": self.resource.version}, format="json")

                self.assertEqual(
                    response.status_code,
                    200,
                    response.data,
                )

                self.resource.refresh_from_db()

                self.assertEqual(
                    self.resource.status,
                    DigitalResource.Status.PUBLISHED,
                )

                self.assert_audit_event(
                    self.resource,
                    "resource.published",
                )

    def test_direct_publishing_on_creation_creates_audit_event(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                uploaded_file = SimpleUploadedFile(
                    "direct_publish.pdf",
                    create_valid_pdf(),
                    content_type="application/pdf",
                )

                response = self.client.post(
                    reverse("resource-list-create"),
                    {
                        "title": "Directly Published Resource",
                        "publisher": self.publisher.pk,
                        "category": self.category.pk,
                        "publication_year": 2025,
                        "calendar_type": "gregorian",
                        "language": "en",
                        "file_path": uploaded_file,
                        "access_policy": "public",
                        "status": "published",
                    },
                    format="multipart",
                )

                self.assertEqual(
                    response.status_code,
                    201,
                    response.data,
                )

                resource = DigitalResource.objects.get(
                    title="Directly Published Resource",
                )

                self.assertEqual(
                    resource.status,
                    DigitalResource.Status.PUBLISHED,
                )

                self.assert_audit_event(
                    resource,
                    "resource.published",
                )

    def test_archiving_resource_creates_audit_event(self):
        url = reverse(
            "resource-detail",
            kwargs={"pk": self.resource.pk},
        )

        response = self.client.delete(url, {"version": self.resource.version}, format="json")

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        self.resource.refresh_from_db()

        self.assertEqual(
            self.resource.status,
            DigitalResource.Status.ARCHIVED,
        )

        self.assert_audit_event(
            self.resource,
            "resource.archived",
        )

    def test_changing_access_policy_creates_audit_event(self):
        available_policies = [
            value
            for value, label in DigitalResource.AccessPolicy.choices
            if value != self.resource.access_policy
        ]

        self.assertTrue(
            available_policies,
            "At least one alternative access policy must exist.",
        )

        new_policy = available_policies[0]

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.resource.pk},
        )

        response = self.client.patch(
            url,
            {"version": self.resource.version, "access_policy": new_policy},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        self.resource.refresh_from_db()

        self.assertEqual(
            self.resource.access_policy,
            new_policy,
        )

        self.assert_audit_event(
            self.resource,
            "resource.access_policy_changed",
        )

    def test_unchanged_access_policy_does_not_create_audit_event(self):
        original_policy = self.resource.access_policy

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.resource.pk},
        )

        response = self.client.patch(
            url,
            {"version": self.resource.version, "title": "Updated Without Policy Change"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        self.resource.refresh_from_db()

        self.assertEqual(
            self.resource.access_policy,
            original_policy,
        )

        event_count = AuditLog.objects.filter(
            actor=self.librarian,
            action_type="resource.access_policy_changed",
            target_entity=self.resource._meta.db_table,
            target_id=self.resource.pk,
        ).count()

        self.assertEqual(event_count, 0)

    @patch(
        "resources.views.record_action",
        side_effect=RuntimeError("Simulated audit failure"),
    )
    def test_direct_publish_audit_failure_removes_new_pdf(
        self,
        mocked_record_action,
    ):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                uploaded_file = SimpleUploadedFile(
                    "failed_direct_publish.pdf",
                    create_valid_pdf(),
                    content_type="application/pdf",
                )

                with self.assertRaises(RuntimeError):
                    self.client.post(
                        reverse("resource-list-create"),
                        {
                            "title": "Failed Direct Publish",
                            "publisher": self.publisher.pk,
                            "category": self.category.pk,
                            "publication_year": 2025,
                            "calendar_type": "gregorian",
                            "language": "en",
                            "file_path": uploaded_file,
                            "access_policy": "public",
                            "status": "published",
                        },
                        format="multipart",
                    )

                self.assertFalse(
                    DigitalResource.objects.filter(
                        title="Failed Direct Publish",
                    ).exists()
                )

                self.assertEqual(
                    get_stored_files(media_root),
                    set(),
                )

                self.assertEqual(
                    AuditLog.objects.filter(
                        action_type="resource.published",
                    ).count(),
                    0,
                )

                mocked_record_action.assert_called_once()

    @patch(
        "resources.views.record_action",
        side_effect=RuntimeError("Simulated audit failure"),
    )
    def test_policy_change_audit_failure_preserves_old_file(
        self,
        mocked_record_action,
    ):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                self.attach_valid_file(self.resource)

                self.resource.refresh_from_db()

                old_file_name = self.resource.file_path.name
                old_policy = self.resource.access_policy
                old_version = self.resource.version

                old_files = get_stored_files(media_root)

                self.assertIn(old_file_name, old_files)

                available_policies = [
                    value
                    for value, label in DigitalResource.AccessPolicy.choices
                    if value != old_policy
                ]

                self.assertTrue(available_policies)

                new_file = SimpleUploadedFile(
                    "replacement_after_audit_failure.pdf",
                    create_valid_pdf() + b"replacement",
                    content_type="application/pdf",
                )

                url = reverse(
                    "resource-detail",
                    kwargs={"pk": self.resource.pk},
                )

                with self.assertRaises(RuntimeError):
                    self.client.patch(
                        url,
                        {
                            "version": self.resource.version,
                            "access_policy": available_policies[0],
                            "file_path": new_file,
                        },
                        format="multipart",
                    )

                self.resource.refresh_from_db()

                self.assertEqual(
                    self.resource.access_policy,
                    old_policy,
                )

                self.assertEqual(
                    self.resource.version,
                    old_version,
                )

                self.assertEqual(
                    self.resource.file_path.name,
                    old_file_name,
                )

                self.assertTrue(
                    self.resource.file_path.storage.exists(
                        old_file_name
                    )
                )

                self.assertEqual(
                    get_stored_files(media_root),
                    old_files,
                )

                self.assertEqual(
                    AuditLog.objects.filter(
                        action_type="resource.access_policy_changed",
                        target_id=self.resource.pk,
                    ).count(),
                    0,
                )

                mocked_record_action.assert_called_once()

    @patch(
        "resources.views.record_action",
        side_effect=RuntimeError("Simulated audit failure"),
    )
    def test_policy_change_audit_failure_preserves_old_cover(
        self,
        mocked_record_action,
    ):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                self.attach_valid_file(self.resource)

                self.resource.cover_image.save(
                    "original_cover.png",
                    ContentFile(create_valid_png()),
                    save=True,
                )

                self.resource.refresh_from_db()

                old_policy = self.resource.access_policy
                old_version = self.resource.version
                old_file_name = self.resource.file_path.name
                old_cover_name = self.resource.cover_image.name

                old_files = get_stored_files(media_root)

                self.assertIn(old_file_name, old_files)
                self.assertIn(old_cover_name, old_files)

                available_policies = [
                    value
                    for value, label in DigitalResource.AccessPolicy.choices
                    if value != old_policy
                ]

                self.assertTrue(available_policies)

                new_cover = SimpleUploadedFile(
                    "replacement_cover.png",
                    create_valid_png(),
                    content_type="image/png",
                )

                url = reverse(
                    "resource-detail",
                    kwargs={"pk": self.resource.pk},
                )

                with self.assertRaises(RuntimeError):
                    self.client.patch(
                        url,
                        {
                            "version": self.resource.version,
                            "access_policy": available_policies[0],
                            "cover_image": new_cover,
                        },
                        format="multipart",
                    )

                self.resource.refresh_from_db()

                self.assertEqual(
                    self.resource.access_policy,
                    old_policy,
                )

                self.assertEqual(
                    self.resource.version,
                    old_version,
                )

                self.assertEqual(
                    self.resource.file_path.name,
                    old_file_name,
                )

                self.assertEqual(
                    self.resource.cover_image.name,
                    old_cover_name,
                )

                self.assertTrue(
                    self.resource.file_path.storage.exists(
                        old_file_name
                    )
                )

                self.assertTrue(
                    self.resource.cover_image.storage.exists(
                        old_cover_name
                    )
                )

                self.assertEqual(
                    get_stored_files(media_root),
                    old_files,
                )

                self.assertEqual(
                    AuditLog.objects.filter(
                        action_type="resource.access_policy_changed",
                        target_id=self.resource.pk,
                    ).count(),
                    0,
                )

                mocked_record_action.assert_called_once()
