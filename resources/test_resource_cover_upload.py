
from io import BytesIO
from tempfile import TemporaryDirectory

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

        self.category = Category.objects.create(
            name="Cover Test Category",
            slug="cover-test-category",
        )

        self.url = reverse("resource-list-create")

    def create_cover_image(self):
        buffer = BytesIO()
        image = Image.new("RGB", (100, 100), color="white")
        image.save(buffer, format="JPEG")

        return SimpleUploadedFile(
            "cover.jpg",
            buffer.getvalue(),
            content_type="image/jpeg",
        )

    def test_librarian_can_upload_resource_with_cover_image(self):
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

        self.assertEqual(response.status_code, 201)

        resource = DigitalResource.objects.get(
            title="Cover Test Book"
        )

        self.assertTrue(resource.cover_image)
        self.assertTrue(
            resource.cover_image.storage.exists(
                resource.cover_image.name
            )
        )

        self.assertTrue(resource.file_path)
        self.assertTrue(
            resource.file_path.storage.exists(
                resource.file_path.name
            )
        )

        self.assertIn("cover_image", response.data)
        self.assertTrue(response.data["cover_image"])
        self.assertNotIn("file_path", response.data)
