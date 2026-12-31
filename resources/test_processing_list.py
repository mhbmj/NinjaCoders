
from hashlib import sha256

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone

from rest_framework import status
from rest_framework.test import APITestCase

from resources.models import DigitalResource, ExtractedContent


User = get_user_model()


class ResourceProcessingListTests(APITestCase):

    def setUp(self):
        self.admin = User.objects.create_user(
            username="processing_list_admin",
            email="processing_list_admin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )

        self.librarian = User.objects.create_user(
            username="processing_list_librarian",
            email="processing_list_librarian@example.com",
            password="TestPassword123!",
            role=User.Role.LIBRARIAN,
        )

        self.member = User.objects.create_user(
            username="processing_list_member",
            email="processing_list_member@example.com",
            password="TestPassword123!",
            role=User.Role.MEMBER,
        )

        self.list_url = reverse("resource-list-create")

        self.pending_resource = self.create_resource(
            "Pending resource",
        )

        self.failed_resource = self.create_resource(
            "Failed resource",
        )

        self.ready_resource = self.create_resource(
            "Ready resource",
        )

        self.create_extracted_content(
            self.pending_resource,
            ExtractedContent.Status.PENDING,
        )

        self.create_extracted_content(
            self.failed_resource,
            ExtractedContent.Status.FAILED,
            error_code="no_text",
        )

        self.create_extracted_content(
            self.ready_resource,
            ExtractedContent.Status.READY,
            content="متن استخراج‌شده آزمایشی",
        )

    def create_resource(self, title):
        return DigitalResource.objects.create(
            title=title,
            file_path="resources/missing.pdf",
            file_type="pdf",
            file_hash=sha256(title.encode()).hexdigest(),
            created_by=self.admin,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
        )

    def create_extracted_content(
        self,
        resource,
        status_value,
        error_code="",
        content="",
    ):
        indexed_at = (
            timezone.now()
            if status_value == ExtractedContent.Status.READY
            else None
        )

        return ExtractedContent.objects.create(
            resource=resource,
            file_hash=resource.file_hash,
            status=status_value,
            error_code=error_code,
            content=content,
            indexed_at=indexed_at,
        )

    def get_result_ids(self, response):
        return {
            item["id"]
            for item in response.data["results"]
        }

    def test_admin_can_include_processing_information(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            self.list_url,
            {"include_processing": "true"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

        results = {
            item["id"]: item
            for item in response.data["results"]
        }

        self.assertIn(self.pending_resource.id, results)
        self.assertIn(self.failed_resource.id, results)
        self.assertIn(self.ready_resource.id, results)

        self.assertEqual(
            results[self.pending_resource.id]["processing"]["status"],
            ExtractedContent.Status.PENDING,
        )

        self.assertEqual(
            results[self.failed_resource.id]["processing"]["status"],
            ExtractedContent.Status.FAILED,
        )

        self.assertEqual(
            results[self.failed_resource.id]["processing"]["error_code"],
            "no_text",
        )

        self.assertEqual(
            results[self.ready_resource.id]["processing"]["status"],
            ExtractedContent.Status.READY,
        )

    def test_librarian_can_include_processing_information(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.get(
            self.list_url,
            {"include_processing": "true"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

        self.assertTrue(
            all(
                "processing" in item
                for item in response.data["results"]
            )
        )

    def test_member_cannot_include_processing_information(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(
            self.list_url,
            {"include_processing": "true"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_anonymous_user_cannot_include_processing_information(self):
        response = self.client.get(
            self.list_url,
            {"include_processing": "true"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_member_cannot_filter_by_processing_status(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(
            self.list_url,
            {"processing_status": "failed"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_processing_status_filter_returns_matching_resources(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            self.list_url,
            {
                "include_processing": "true",
                "processing_status": "failed",
            },
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

        returned_ids = self.get_result_ids(response)

        self.assertEqual(
            returned_ids,
            {self.failed_resource.id},
        )

        self.assertEqual(response.data["count"], 1)

    def test_processing_status_filter_supports_pending(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.get(
            self.list_url,
            {
                "include_processing": "true",
                "processing_status": "pending",
            },
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            self.get_result_ids(response),
            {self.pending_resource.id},
        )

    def test_processing_status_filter_supports_ready(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            self.list_url,
            {
                "include_processing": "true",
                "processing_status": "ready",
            },
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            self.get_result_ids(response),
            {self.ready_resource.id},
        )

    def test_processing_status_implies_inclusion_and_excludes_stale_results(self):
        self.client.force_authenticate(user=self.admin)
        params = {"processing_status": "failed"}
        response = self.client.get(self.list_url, params)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["processing"]["status"], "failed")
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.failed_resource.file_hash = "f" * 64
        self.failed_resource.save(update_fields=["file_hash"])
        self.assertEqual(self.client.get(self.list_url, params).data["count"], 0)

    def test_invalid_processing_status_is_rejected(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            self.list_url,
            {
                "include_processing": "true",
                "processing_status": "unknown",
            },
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.assertIn("processing_status", response.data["errors"])

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_invalid_include_processing_value_is_rejected(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            self.list_url,
            {"include_processing": "yes"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.assertIn("include_processing", response.data["errors"])

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_duplicate_include_processing_parameter_is_rejected(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            f"{self.list_url}?include_processing=true&include_processing=false"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.assertIn("include_processing", response.data["errors"])

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_duplicate_processing_status_parameter_is_rejected(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            f"{self.list_url}?include_processing=true"
            "&processing_status=failed&processing_status=ready"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.assertIn("processing_status", response.data["errors"])

        self.assertEqual(
            response["Cache-Control"],
            "private, no-store",
        )

    def test_resource_without_extracted_content_has_null_processing(self):
        resource = self.create_resource(
            "Resource without extraction",
        )

        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            self.list_url,
            {"include_processing": "true"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        resource_data = next(
            item
            for item in response.data["results"]
            if item["id"] == resource.id
        )

        self.assertIsNone(resource_data["processing"])

    def test_normal_resource_list_does_not_include_processing(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(self.list_url)

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertTrue(
            all(
                "processing" not in item
                for item in response.data["results"]
            )
        )

    def test_include_processing_false_is_invalid(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.get(self.list_url, {"include_processing": "false"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("include_processing", response.data["errors"])
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_processing_status_filter_is_applied_before_pagination(self):
        self.client.force_authenticate(user=self.admin)

        for number in range(12):
            resource = self.create_resource(
                f"Additional failed resource {number}",
            )

            self.create_extracted_content(
                resource,
                ExtractedContent.Status.FAILED,
                error_code="no_text",
            )

        response = self.client.get(
            self.list_url,
            {
                "include_processing": "true",
                "processing_status": "failed",
                "page_size": 5,
            },
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(response.data["count"], 13)
        self.assertEqual(len(response.data["results"]), 5)

        self.assertTrue(
            all(
                item["processing"]["status"]
                == ExtractedContent.Status.FAILED
                for item in response.data["results"]
            )
        )

    def test_processing_information_does_not_expose_retry_for_missing_file(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            self.list_url,
            {"include_processing": "true"},
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        failed_item = next(
            item
            for item in response.data["results"]
            if item["id"] == self.failed_resource.id
        )

        self.assertFalse(
            failed_item["processing"]["can_retry"]
        )

    def test_processing_list_does_not_change_normal_list_visibility(self):
        self.client.force_authenticate(user=self.member)

        normal_response = self.client.get(self.list_url)

        self.assertEqual(
            normal_response.status_code,
            status.HTTP_200_OK,
        )

        processing_response = self.client.get(
            self.list_url,
            {"include_processing": "true"},
        )

        self.assertEqual(
            processing_response.status_code,
            status.HTTP_403_FORBIDDEN,
        )
