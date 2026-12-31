
import tempfile
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse

from rest_framework.test import APITestCase

from PIL import Image

from .models import Category, DigitalResource


User = get_user_model()


def create_sample_pdf(title):
    """Return a minimal PDF-like file recognized by the file validator."""
    content = (
        "%PDF-1.4\n"
        "1 0 obj\n"
        "<< /Type /Catalog /Pages 2 0 R >>\n"
        "endobj\n"
        "2 0 obj\n"
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n"
        "endobj\n"
        "3 0 obj\n"
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        "/Contents 4 0 R /Resources << >> >>\n"
        "endobj\n"
        "4 0 obj\n"
        "<< /Length 0 >>\n"
        "stream\n"
        "\n"
        "endstream\n"
        "endobj\n"
        "trailer\n"
        "<< /Root 1 0 R /Size 5 >>\n"
        "startxref\n"
        "0\n"
        "%%EOF\n"
    )
    return content.encode("latin-1")


class ResourceCoverUploadTests(APITestCase):
    def setUp(self):
        self.temp_media = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_media.cleanup)

        self.media_override = override_settings(
            MEDIA_ROOT=self.temp_media.name
        )
        self.media_override.enable()
        self.addCleanup(self.media_override.disable)

        self.librarian = User.objects.create_user(
            username="cover_librarian",
            email="cover_librarian@example.com",
            password="test-password",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE,
            is_active=True,
        )

        self.member = User.objects.create_user(
            username="cover_member",
            email="cover_member@example.com",
            password="test-password",
            role=User.Role.MEMBER,
            account_status=User.AccountStatus.ACTIVE,
            is_active=True,
        )

        self.category = Category.objects.create(
            name="Cover Test Category"
        )
        self.url = reverse("resource-list-create")

    def close_response_file(self, response):
        """
        Close response resources without triggering response.close()
        and Django's request_finished signal.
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
        image = Image.new("RGB", (100, 100), color="blue")
        image_buffer = BytesIO()
        image.save(image_buffer, format="JPEG")
        image_buffer.seek(0)

        return SimpleUploadedFile(
            "cover.jpg",
            image_buffer.read(),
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
                "file_path": resource_file,
                "cover_image": cover_image,
            },
            format="multipart",
        )

        if response.status_code != 201:
            return response

        publish_url = reverse(
            "resource-publish",
            kwargs={"pk": response.data["id"]},
        )

        publish_response = self.client.post(publish_url, {"version": response.data["version"]}, format="json")

        if publish_response.status_code != 200:
            self.fail(
                "Resource publishing failed: "
                f"{publish_response.status_code} - "
                f"{publish_response.data}"
            )

        return response

    def get_cover_path(self, resource):
        return Path(self.temp_media.name) / resource.cover_image.name

    def get_cover_url(self, resource):
        return reverse(
            "resource-cover",
            kwargs={
                "path": Path(resource.cover_image.name).name
            },
        )

    def assert_cover_access(self, resource, expected_status):
        response = self.client.get(
            self.get_cover_url(resource)
        )

        self.close_response_file(response)

        self.assertEqual(
            response.status_code,
            expected_status,
        )

    def test_librarian_can_upload_resource_with_cover_image(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        self.assertTrue(resource.cover_image)
        self.assertTrue(self.get_cover_path(resource).exists())

    def test_uploaded_cover_url_returns_actual_image(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        cover_response = self.client.get(
            self.get_cover_url(resource)
        )

        try:
            self.assertEqual(cover_response.status_code, 200)
            self.assertEqual(
                cover_response["Content-Type"],
                "image/jpeg",
            )
            self.assertTrue(cover_response.getvalue())
        finally:
            self.close_response_file(cover_response)

    def test_uploaded_cover_is_included_in_resource_catalog(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        self.assertTrue(resource.cover_image)

    def test_original_resource_file_is_not_served_by_cover_route(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        cover_response = self.client.get(
            self.get_cover_url(resource)
        )

        try:
            self.assertEqual(cover_response.status_code, 200)

            self.assertNotEqual(
                cover_response["Content-Type"],
                "application/pdf",
            )

            self.assertTrue(cover_response.getvalue())
        finally:
            self.close_response_file(cover_response)

    def test_uploaded_files_are_cleaned_up_when_save_fails(self):
        self.client.force_authenticate(user=self.librarian)

        resource_file = SimpleUploadedFile(
            "book.pdf",
            create_sample_pdf("Cover Test Book"),
            content_type="application/pdf",
        )

        cover_image = self.create_cover_image()
        original_save = DigitalResource.save

        def save_then_raise(resource, *args, **kwargs):
            original_save(resource, *args, **kwargs)
            raise RuntimeError(
                "Simulated database save failure"
            )

        with patch.object(
            DigitalResource,
            "save",
            save_then_raise,
        ):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    self.url,
                    {
                        "title": "Cover Test Book",
                        "category": self.category.id,
                        "language": "en",
                        "access_policy": (
                            DigitalResource.AccessPolicy.PUBLIC
                        ),
                        "file_path": resource_file,
                        "cover_image": cover_image,
                    },
                    format="multipart",
                )

        self.assertEqual(
            DigitalResource.objects.count(),
            0,
        )

        media_files = [
            path
            for path in Path(self.temp_media.name).rglob("*")
            if path.is_file()
        ]

        self.assertEqual(media_files, [])

    def test_members_cover_requires_active_member(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        resource.access_policy = (
            DigitalResource.AccessPolicy.MEMBERS
        )
        resource.save(update_fields=["access_policy"])

        self.client.force_authenticate(user=self.member)

        self.assert_cover_access(resource, 200)

    def test_confidential_cover_is_hidden_from_non_managers(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        resource.access_policy = (
            DigitalResource.AccessPolicy.CONFIDENTIAL
        )
        resource.save(update_fields=["access_policy"])

        self.client.force_authenticate(user=self.member)

        self.assert_cover_access(resource, 404)

    def test_draft_cover_is_hidden_from_non_managers(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        resource.status = DigitalResource.Status.DRAFT
        resource.save(update_fields=["status"])

        self.client.force_authenticate(user=self.member)

        self.assert_cover_access(resource, 404)

    def test_archived_cover_is_hidden_from_non_managers(self):
        response = self.upload_resource_with_cover()

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            pk=response.data["id"]
        )

        resource.status = DigitalResource.Status.ARCHIVED
        resource.save(update_fields=["status"])

        self.client.force_authenticate(user=self.member)

        self.assert_cover_access(resource, 404)
