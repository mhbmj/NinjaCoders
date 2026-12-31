
import uuid
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone

from rest_framework import status
from rest_framework.test import APITestCase

from resources.models import DigitalResource, ExtractedContent


User = get_user_model()


class ResourceProcessingStatusTests(APITestCase):

    def setUp(self):
        self.admin = User.objects.create_user(
            username="processing_admin",
            email="processing_admin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )

        self.librarian = User.objects.create_user(
            username="processing_librarian",
            email="processing_librarian@example.com",
            password="TestPassword123!",
            role=User.Role.LIBRARIAN,
        )

        self.member = User.objects.create_user(
            username="processing_member",
            email="processing_member@example.com",
            password="TestPassword123!",
            role=User.Role.MEMBER,
        )

        self.resource = DigitalResource.objects.create(
            title="Processing test resource",
            created_by=self.admin,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
        )

        self.status_url = reverse(
            "resource-processing-status",
            args=[self.resource.pk],
        )

        self.retry_url = reverse(
            "resource-processing-retry",
            args=[self.resource.pk],
        )

    def create_extracted_content(self, status_value, error_code=""):
        return ExtractedContent.objects.create(
            resource=self.resource,
            file_hash="a" * 64,
            status=status_value,
            error_code=error_code,
        )

    def test_admin_can_view_processing_status(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(self.status_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data["processing"])
        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_librarian_can_view_processing_status(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.get(self.status_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_member_cannot_view_processing_status(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.status_url)

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_admin_can_view_failed_processing_details(self):
        self.resource.file_path = "resources/test.pdf"
        self.resource.file_hash = "a" * 64
        self.resource.file_type = DigitalResource.FileType.PDF
        self.resource.save(
            update_fields=[
                "file_path",
                "file_hash",
                "file_type",
            ]
        )

        extracted = self.create_extracted_content(
            ExtractedContent.Status.FAILED,
            error_code="no_text",
        )

        self.client.force_authenticate(user=self.admin)

        storage = self.resource.file_path.storage

        with patch.object(storage, "exists", return_value=True):
            response = self.client.get(self.status_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["processing"]["attempt_id"],
            str(extracted.attempt_id),
        )
        self.assertEqual(
            response.data["processing"]["error_code"],
            "no_text",
        )
        self.assertTrue(response.data["processing"]["can_retry"])
        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_status_ignores_stale_hash(self):
        self.resource.file_path = "resources/test.pdf"
        self.resource.file_hash = "b" * 64
        self.resource.save()
        self.create_extracted_content(ExtractedContent.Status.FAILED, error_code="no_text")
        self.client.force_authenticate(user=self.admin)
        self.assertIsNone(self.client.get(self.status_url).data["processing"])

    def test_failed_processing_cannot_retry_without_file(self):
        self.resource.file_path = "resources/missing.pdf"
        self.resource.file_hash = "a" * 64
        self.resource.save()
        extracted = self.create_extracted_content(
            ExtractedContent.Status.FAILED,
            error_code="no_text",
        )

        self.client.force_authenticate(user=self.admin)

        response = self.client.get(self.status_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["processing"]["attempt_id"],
            str(extracted.attempt_id),
        )
        self.assertFalse(response.data["processing"]["can_retry"])

    def test_member_cannot_retry_processing(self):
        self.create_extracted_content(
            ExtractedContent.Status.FAILED,
            error_code="no_text",
        )

        self.client.force_authenticate(user=self.member)

        response = self.client.post(
            self.retry_url,
            {"attempt_id": str(uuid.uuid4())},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )


class ResourceProcessingRetryTests(APITestCase):

    def setUp(self):
        self.admin = User.objects.create_user(
            username="retry_admin",
            email="retry_admin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )

        self.resource = DigitalResource.objects.create(
            title="Retry test resource",
            created_by=self.admin,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
        )

        self.resource.file_path = "resources/test.pdf"
        self.resource.file_hash = "b" * 64
        self.resource.file_type = DigitalResource.FileType.PDF
        self.resource.save(
            update_fields=[
                "file_path",
                "file_hash",
                "file_type",
            ]
        )

        self.extracted = ExtractedContent.objects.create(
            resource=self.resource,
            file_hash=self.resource.file_hash,
            status=ExtractedContent.Status.FAILED,
            error_code="unreadable_file",
        )

        self.retry_url = reverse(
            "resource-processing-retry",
            args=[self.resource.pk],
        )

        self.client.force_authenticate(user=self.admin)

    def post_retry_with_existing_file(self, attempt_id):
        storage = self.resource.file_path.storage

        with patch.object(storage, "exists", return_value=True):
            return self.client.post(
                self.retry_url,
                {"attempt_id": str(attempt_id)},
                format="json",
            )

    def test_retry_creates_new_pending_attempt(self):
        old_attempt_id = self.extracted.attempt_id

        response = self.post_retry_with_existing_file(old_attempt_id)

        self.assertEqual(
            response.status_code,
            status.HTTP_202_ACCEPTED,
        )

        self.extracted.refresh_from_db()

        self.assertEqual(
            self.extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertNotEqual(
            self.extracted.attempt_id,
            old_attempt_id,
        )
        self.assertEqual(self.extracted.content, "")
        self.assertIsNone(self.extracted.indexed_at)
        self.assertEqual(self.extracted.error_code, "")
        self.assertIsNone(self.extracted.heartbeat_at)
        self.assertEqual(self.extracted.automatic_attempts, 0)

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )
        self.assertEqual(
            response["Location"],
            reverse(
                "resource-processing-status",
                args=[self.resource.pk],
            ),
        )

    def test_retry_rejects_old_attempt_id(self):
        old_attempt_id = self.extracted.attempt_id

        self.extracted.attempt_id = uuid.uuid4()
        self.extracted.save(update_fields=["attempt_id"])

        response = self.post_retry_with_existing_file(old_attempt_id)

        self.assertEqual(
            response.status_code,
            status.HTTP_409_CONFLICT,
        )
        self.assertEqual(response.data["code"], "stale_attempt")
        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_retry_rejects_non_failed_attempt(self):
        self.extracted.status = ExtractedContent.Status.READY
        self.extracted.content = "متن آزمایشی"
        self.extracted.indexed_at = timezone.now()
        self.extracted.error_code = ""
        self.extracted.save()

        response = self.post_retry_with_existing_file(
            self.extracted.attempt_id
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_409_CONFLICT,
        )
        self.assertEqual(response.data["code"], "not_retryable")

    def test_retry_requires_attempt_id(self):
        response = self.client.post(
            self.retry_url,
            {},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            response.data["code"],
            "attempt_id_required",
        )
        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_retry_rejects_extra_fields(self):
        response = self.client.post(self.retry_url, {
            "attempt_id": str(self.extracted.attempt_id), "other": 1,
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("other", response.data["errors"])
