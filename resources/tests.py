
import os
import tempfile
from io import BytesIO
from zipfile import ZipFile

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import (
    SimpleTestCase,
    TestCase,
    override_settings,
)
from django.urls import reverse

from rest_framework.test import APITestCase

from .models import (
    DigitalResource,
    Category,
    Publisher,
    Author,
)
from .services import calculate_file_hash, save_resource_file
from .validators import validate_resource_file, MAX_FILE_SIZE


User = get_user_model()


class ResourceFileValidationTests(SimpleTestCase):

    def test_valid_pdf_is_accepted(self):
        uploaded_file = SimpleUploadedFile(
            "book.pdf",
            b"%PDF-1.7\nValid PDF content",
            content_type="application/pdf"
        )

        result = validate_resource_file(uploaded_file)
        self.assertEqual(result.name, "book.pdf")

    def test_valid_epub_is_accepted(self):
        buffer = BytesIO()

        with ZipFile(buffer, "w") as epub:
            epub.writestr(
                "mimetype",
                "application/epub+zip",
                compress_type=0
            )

        uploaded_file = SimpleUploadedFile(
            "book.epub",
            buffer.getvalue(),
            content_type="application/epub+zip"
        )

        result = validate_resource_file(uploaded_file)
        self.assertEqual(result.name, "book.epub")

    def test_invalid_extension_is_rejected(self):
        uploaded_file = SimpleUploadedFile(
            "book.txt",
            b"Some text",
            content_type="text/plain"
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded_file)

    def test_file_larger_than_50_mb_is_rejected(self):
        uploaded_file = SimpleUploadedFile(
            "large.pdf",
            b"%PDF-" + b"A" * MAX_FILE_SIZE,
            content_type="application/pdf"
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded_file)

    def test_fake_pdf_is_rejected(self):
        uploaded_file = SimpleUploadedFile(
            "fake.pdf",
            b"This is not a PDF file",
            content_type="application/pdf"
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded_file)


class ResourceHashTests(SimpleTestCase):

    def test_same_content_produces_same_hash(self):
        content = b"%PDF-1.7\nSame book content"

        file_one = SimpleUploadedFile(
            "book1.pdf",
            content,
            content_type="application/pdf"
        )

        file_two = SimpleUploadedFile(
            "book2.pdf",
            content,
            content_type="application/pdf"
        )

        self.assertEqual(
            calculate_file_hash(file_one),
            calculate_file_hash(file_two)
        )

    def test_different_content_produces_different_hash(self):
        file_one = SimpleUploadedFile(
            "book1.pdf",
            b"%PDF-1.7\nFirst book",
            content_type="application/pdf"
        )

        file_two = SimpleUploadedFile(
            "book2.pdf",
            b"%PDF-1.7\nSecond book",
            content_type="application/pdf"
        )

        self.assertNotEqual(
            calculate_file_hash(file_one),
            calculate_file_hash(file_two)
        )


class DuplicateResourceTests(TestCase):

    def test_duplicate_file_is_rejected(self):
        user = User.objects.create_user(
            username="testuser",
            email="test@example.com",
            password="TestPassword123!"
        )

        category = Category.objects.create(
            name="Test Category",
            slug="test-category"
        )

        publisher = Publisher.objects.create(
            name="Test Publisher"
        )

        content = b"%PDF-1.7\nDuplicate book"

        uploaded_file = SimpleUploadedFile(
            "book.pdf",
            content,
            content_type="application/pdf"
        )

        file_hash = calculate_file_hash(uploaded_file)

        existing_resource = DigitalResource(
            title="Existing Book",
            publisher=publisher,
            category=category,
            publication_year=2024,
            language="en",
            file_type=DigitalResource.FileType.PDF,
            file_size=len(content),
            file_hash=file_hash,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=user
        )

        existing_resource.file_path.name = "resources/existing.pdf"
        existing_resource.save()

        duplicate_file = SimpleUploadedFile(
            "duplicate.pdf",
            content,
            content_type="application/pdf"
        )

        new_resource = DigitalResource(
            title="Duplicate Book",
            publisher=publisher,
            category=category,
            publication_year=2024,
            language="en",
            file_type=DigitalResource.FileType.PDF,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=user
        )

        with self.assertRaises(ValidationError):
            save_resource_file(new_resource, duplicate_file)


class ResourceAPITests(APITestCase):

    def setUp(self):
        self.member = User.objects.create_user(
            username="member",
            email="member@example.com",
            password="TestPassword123!",
            role=User.Role.MEMBER
        )

        self.librarian = User.objects.create_user(
            username="librarian",
            email="librarian@example.com",
            password="TestPassword123!",
            role=User.Role.LIBRARIAN
        )

        self.category = Category.objects.create(
            name="Programming",
            slug="programming"
        )

        self.publisher = Publisher.objects.create(
            name="Test Publisher"
        )

        self.published_resource = DigitalResource.objects.create(
            title="Published Book",
            publisher=self.publisher,
            category=self.category,
            publication_year=2024,
            language="en",
            file_path="resources/published.pdf",
            file_type=DigitalResource.FileType.PDF,
            file_size=100,
            file_hash="a" * 64,
            status=DigitalResource.Status.PUBLISHED,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.librarian
        )

        self.draft_resource = DigitalResource.objects.create(
            title="Draft Book",
            publisher=self.publisher,
            category=self.category,
            publication_year=2024,
            language="en",
            file_path="resources/draft.pdf",
            file_type=DigitalResource.FileType.PDF,
            file_size=100,
            file_hash="b" * 64,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.librarian
        )

        self.list_url = reverse("resource-list-create")

    def test_anonymous_user_sees_only_published_resources(self):
        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["title"],
            "Published Book"
        )

    def test_member_sees_only_published_resources(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)

    def test_librarian_can_see_draft_resources(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)

    def test_member_cannot_create_resource(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.post(
            self.list_url,
            {},
            format="multipart"
        )

        self.assertEqual(response.status_code, 403)

    def test_inactive_librarian_cannot_create_resource(self):
        inactive_librarian = User.objects.create_user(
            username="inactive_librarian",
            email="inactive@example.com",
            password="TestPassword123!",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.INACTIVE
        )

        self.client.force_authenticate(user=inactive_librarian)

        response = self.client.post(
            self.list_url,
            {},
            format="multipart"
        )

        self.assertEqual(response.status_code, 403)

    def test_blocked_librarian_cannot_create_resource(self):
        blocked_librarian = User.objects.create_user(
            username="blocked_librarian",
            email="blocked@example.com",
            password="TestPassword123!",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.BLOCKED
        )

        self.client.force_authenticate(user=blocked_librarian)

        response = self.client.post(
            self.list_url,
            {},
            format="multipart"
        )

        self.assertEqual(response.status_code, 403)

    def test_librarian_can_see_resource_detail(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.get(
            reverse(
                "resource-detail",
                kwargs={"pk": self.draft_resource.pk}
            )
        )

        self.assertEqual(response.status_code, 200)

    def test_member_cannot_see_draft_resource_detail(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(
            reverse(
                "resource-detail",
                kwargs={"pk": self.draft_resource.pk}
            )
        )

        self.assertEqual(response.status_code, 404)

    def test_resource_list_is_paginated(self):
        response = self.client.get(self.list_url)

        self.assertIn("results", response.data)
        self.assertIn("count", response.data)

    def test_librarian_can_create_resource_with_pdf(self):
        author = Author.objects.create(
            name="Test Author"
        )

        uploaded_file = SimpleUploadedFile(
            "my_book.pdf",
            b"%PDF-1.7\nThis is a valid PDF test file.",
            content_type="application/pdf"
        )

        self.client.force_authenticate(user=self.librarian)

        with tempfile.TemporaryDirectory() as temp_dir:
            with override_settings(MEDIA_ROOT=temp_dir):

                response = self.client.post(
                    self.list_url,
                    {
                        "title": "New Test Book",
                        "publisher": self.publisher.id,
                        "category": self.category.id,
                        "authors": [author.id],
                        "publication_year": 2025,
                        "language": "en",
                        "file_path": uploaded_file,
                        "file_type": "pdf",
                        "access_policy": "public",
                        "status": "draft",
                    },
                    format="multipart"
                )

                self.assertEqual(response.status_code, 201)

                resource = DigitalResource.objects.get(
                    title="New Test Book"
                )

                self.assertEqual(
                    resource.authors.count(),
                    1
                )

                self.assertEqual(
                    resource.authors.first(),
                    author
                )

                self.assertTrue(
                    os.path.exists(
                        os.path.join(
                            temp_dir,
                            resource.file_path.name
                        )
                    )
                )

                self.assertNotEqual(
                    os.path.basename(resource.file_path.name),
                    "my_book.pdf"
                )
