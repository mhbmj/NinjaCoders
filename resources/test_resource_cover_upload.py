
from io import BytesIO
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse

from rest_framework.test import APITestCase

from PIL import Image

from resources.models import Category, DigitalResource
from resources.management.commands.seed_data import create_sample_pdf


User = get_user_model()


class ResourceCoverUploadTests(APITestCase):

    def setUp(self):
        self.media_directory = TemporaryDirectory()
        self.addCleanup(self.media_directory.cleanup)

        self.media_override = override_settings(
            MEDIA_ROOT=self.media_directory.name
        )
        self.media_override.enable()
        self.addCleanup(self.media_override.disable)

        self.librarian = User.objects.create_user(
            username="cover_test_librarian",
            email="cover_librarian@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.member = User.objects.create_user(
            username="cover_test_member",
            email="cover_member@example.com",
            password="test-password-123",
            role=User.Role.MEMBER,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.category = Category.objects.create(
            name="Cover Test Category",
            slug="cover-test-category",
        )

        self.url = reverse("resource-list-create")

    def close_streaming_file(self, response):
        """
        Close resources registered by Django's streaming response
        without calling response.close() and emitting request_finished.
        """
        resource_closers = getattr(
            response,
            "_resource_closers",
            [],
        )

        for closer in resource_closers:
            closer()

        resource_closers.clear()

    def create_cover_image(self):
        buffer = BytesIO()
        image = Image.new("RGB", (100, 100), color="white")
        image.save(buffer, format="JPEG")

        return SimpleUploadedFile(
            "cover.jpg",
            buffer.getvalue(),
            content_type="image/jpeg",
        )

    def upload_resource_with_cover(self):
        self.client.force_authenticate(user=self.librarian)

        resource_file = SimpleUploadedFile(
            "book.pdf",
            create_sample_pdf("Cover Test Book"),
            content_type="application/pdf",
        )

        cover_image = self.create_cover_image()

        response = self.client.post(
            self.url,
            {
                "title": "Cover Test Book",
                "category": self.category.id,
                "language": "en",
                "access_policy": DigitalResource.AccessPolicy.PUBLIC,
                "status": DigitalResource.Status.PUBLISHED,
                "file_path": resource_file,
                "cover_image": cover_image,
            },
            format="multipart",
        )

        return response

    def get_cover_path(self, upload_response):
        cover_url = upload_response.data["cover_image"]
        return urlsplit(cover_url).path

    def assert_cover_access(
        self,
        cover_path,
        expected_status,
        user=None,
    ):
        self.client.force_authenticate(user=user)

        response = self.client.get(cover_path)

        try:
            self.assertEqual(
                response.status_code,
                expected_status,
            )
        finally:
            self.close_streaming_file(response)

    def test_librarian_can_upload_resource_with_cover_image(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(title="Cover Test Book")

        self.assertTrue(resource.cover_image)
        self.assertTrue(
            resource.cover_image.storage.exists(resource.cover_image.name)
        )
        self.assertTrue(resource.file_path)
        self.assertTrue(
            resource.file_path.storage.exists(resource.file_path.name)
        )

        self.assertIn("cover_image", response.data)
        self.assertTrue(response.data["cover_image"])
        self.assertNotIn("file_path", response.data)

    def test_uploaded_cover_url_returns_actual_image(self):
        upload_response = self.upload_resource_with_cover()

        self.assertEqual(upload_response.status_code, 201)

        cover_path = self.get_cover_path(upload_response)

        cover_response = self.client.get(cover_path)

        try:
            self.assertEqual(
                cover_response.status_code,
                200,
                (
                    f"Cover path: {cover_path}\n"
                    f"MEDIA_ROOT: {self.media_directory.name}\n"
                    f"Response status: {cover_response.status_code}\n"
                    f"Content-Type: "
                    f"{cover_response.get('Content-Type', 'not set')}"
                ),
            )

            self.assertEqual(
                cover_response["Content-Type"],
                "image/jpeg",
            )

            image_content = b"".join(
                cover_response.streaming_content
            )

            self.assertTrue(
                image_content.startswith(b"\xff\xd8"),
                "The returned file is not a valid JPEG image.",
            )

        finally:
            self.close_streaming_file(cover_response)

    def test_uploaded_cover_is_included_in_resource_catalog(self):
        upload_response = self.upload_resource_with_cover()

        self.assertEqual(upload_response.status_code, 201)

        resource_id = upload_response.data["id"]

        catalog_response = self.client.get(self.url)

        self.assertEqual(catalog_response.status_code, 200)

        catalog_resources = catalog_response.data["results"]

        uploaded_resource = next(
            (
                item
                for item in catalog_resources
                if item["id"] == resource_id
            ),
            None,
        )

        self.assertIsNotNone(uploaded_resource)
        self.assertTrue(uploaded_resource["cover_image"])

    def test_original_resource_file_is_not_served_by_cover_route(self):
        upload_response = self.upload_resource_with_cover()

        self.assertEqual(upload_response.status_code, 201)

        resource = DigitalResource.objects.get(title="Cover Test Book")

        original_file_url = resource.file_path.url
        original_file_path = urlsplit(original_file_url).path

        file_response = self.client.get(original_file_path)

        self.assertEqual(file_response.status_code, 404)

    def test_uploaded_files_are_cleaned_up_when_save_fails(self):
        original_save = DigitalResource.save
        saved_files = []

        def save_then_fail(resource, *args, **kwargs):
            original_save(resource, *args, **kwargs)

            saved_files.append(
                (
                    resource.file_path.storage,
                    resource.file_path.name,
                )
            )

            saved_files.append(
                (
                    resource.cover_image.storage,
                    resource.cover_image.name,
                )
            )

            for storage, file_name in saved_files:
                self.assertTrue(
                    storage.exists(file_name),
                    f"File was not saved before simulated failure: {file_name}",
                )

            raise RuntimeError("Simulated failure after resource save.")

        with patch.object(
            DigitalResource,
            "save",
            new=save_then_fail,
        ):
            with self.assertRaisesRegex(
                RuntimeError,
                "Simulated failure after resource save.",
            ):
                self.upload_resource_with_cover()

        self.assertFalse(
            DigitalResource.objects.filter(
                title="Cover Test Book"
            ).exists(),
            "The resource record should have been rolled back.",
        )

        self.assertEqual(
            len(saved_files),
            2,
            "Both the original file and cover image should have been saved.",
        )

        for storage, file_name in saved_files:
            self.assertFalse(
                storage.exists(file_name),
                f"Orphaned uploaded file was not cleaned up: {file_name}",
            )

    def test_members_cover_requires_active_member(self):
        upload_response = self.upload_resource_with_cover()

        self.assertEqual(upload_response.status_code, 201)

        resource = DigitalResource.objects.get(title="Cover Test Book")
        resource.access_policy = DigitalResource.AccessPolicy.MEMBERS
        resource.save(update_fields=["access_policy"])

        cover_path = self.get_cover_path(upload_response)

        self.assert_cover_access(
            cover_path,
            200,
            user=self.member,
        )

        inactive_member = User.objects.create_user(
            username="cover_test_inactive_member",
            email="cover_inactive_member@example.com",
            password="test-password-123",
            role=User.Role.MEMBER,
            account_status=User.AccountStatus.INACTIVE,
        )

        self.assert_cover_access(
            cover_path,
            404,
            user=inactive_member,
        )

        self.assert_cover_access(
            cover_path,
            404,
            user=None,
        )

        self.assert_cover_access(
            cover_path,
            200,
            user=self.librarian,
        )

    def test_confidential_cover_is_hidden_from_non_managers(self):
        upload_response = self.upload_resource_with_cover()

        self.assertEqual(upload_response.status_code, 201)

        resource = DigitalResource.objects.get(title="Cover Test Book")
        resource.access_policy = DigitalResource.AccessPolicy.CONFIDENTIAL
        resource.save(update_fields=["access_policy"])

        cover_path = self.get_cover_path(upload_response)

        self.assert_cover_access(
            cover_path,
            404,
            user=None,
        )

        self.assert_cover_access(
            cover_path,
            404,
            user=self.member,
        )

        self.assert_cover_access(
            cover_path,
            200,
            user=self.librarian,
        )

    def test_draft_cover_is_hidden_from_non_managers(self):
        upload_response = self.upload_resource_with_cover()

        self.assertEqual(upload_response.status_code, 201)

        resource = DigitalResource.objects.get(title="Cover Test Book")
        resource.status = DigitalResource.Status.DRAFT
        resource.save(update_fields=["status"])

        cover_path = self.get_cover_path(upload_response)

        self.assert_cover_access(
            cover_path,
            404,
            user=None,
        )

        self.assert_cover_access(
            cover_path,
            404,
            user=self.member,
        )

        self.assert_cover_access(
            cover_path,
            200,
            user=self.librarian,
        )

    def test_archived_cover_is_hidden_from_non_managers(self):
        upload_response = self.upload_resource_with_cover()

        self.assertEqual(upload_response.status_code, 201)

        resource = DigitalResource.objects.get(title="Cover Test Book")
        resource.status = DigitalResource.Status.ARCHIVED
        resource.save(update_fields=["status"])

        cover_path = self.get_cover_path(upload_response)

        self.assert_cover_access(
            cover_path,
            404,
            user=None,
        )

        self.assert_cover_access(
            cover_path,
            404,
            user=self.member,
        )

        self.assert_cover_access(
            cover_path,
            200,
            user=self.librarian,
        )
