
import os
import tempfile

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

    def test_publishing_resource_creates_audit_event(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                self.attach_valid_file(self.resource)

                url = reverse(
                    "resource-publish",
                    kwargs={"pk": self.resource.pk},
                )

                response = self.client.post(url)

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
                    "resource.publish",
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
                    "resource.publish",
                )

    def test_archiving_resource_creates_audit_event(self):
        url = reverse(
            "resource-detail",
            kwargs={"pk": self.resource.pk},
        )

        response = self.client.delete(url)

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
            "resource.archive",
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
            {"access_policy": new_policy},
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
            "resource.access_policy_change",
        )

    def test_unchanged_access_policy_does_not_create_audit_event(self):
        original_policy = self.resource.access_policy

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.resource.pk},
        )

        response = self.client.patch(
            url,
            {"title": "Updated Without Policy Change"},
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
            action_type="resource.access_policy_change",
            target_entity=self.resource._meta.db_table,
            target_id=self.resource.pk,
        ).count()

        self.assertEqual(event_count, 0)
