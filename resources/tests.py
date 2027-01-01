
import hashlib
import os
import tempfile
from io import BytesIO, StringIO
from zipfile import ZIP_STORED, ZipFile

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from audit.models import AuditLog
from rest_framework.test import APITestCase

from .models import DigitalResource, Category, Publisher, Author
from .services import calculate_file_hash, save_resource_file
from .validators import validate_resource_file, MAX_FILE_SIZE


User = get_user_model()


def create_valid_pdf():
    """Return bytes that filetype recognizes as a PDF."""
    return b"%PDF-1.4\n" + (b"PDF test content\n" * 30)


def create_valid_epub():
    """Create a minimal structurally valid EPUB archive."""
    buffer = BytesIO()

    container_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
<container
    xmlns="urn:oasis:names:tc:opendocument:xmlns:container"
    version="1.0">
    <rootfiles>
        <rootfile
            full-path="OEBPS/content.opf"
            media-type="application/oebps-package+xml"/>
    </rootfiles>
</container>
"""

    package_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
<package
    xmlns="http://www.idpf.org/2007/opf"
    version="3.0"
    unique-identifier="book-id">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:identifier id="book-id">test-book-001</dc:identifier>
        <dc:title>Test EPUB</dc:title>
        <dc:language>en</dc:language>
    </metadata>
    <manifest>
        <item
            id="chapter1"
            href="chapter1.xhtml"
            media-type="application/xhtml+xml"/>
    </manifest>
    <spine>
        <itemref idref="chapter1"/>
    </spine>
</package>
"""

    chapter_xhtml = b"""<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
    <head>
        <title>Test Chapter</title>
    </head>
    <body>
        <h1>Test EPUB Chapter</h1>
        <p>This is a test chapter.</p>
    </body>
</html>
"""

    with ZipFile(buffer, "w") as epub:
        epub.writestr(
            "mimetype",
            "application/epub+zip",
            compress_type=ZIP_STORED,
        )
        epub.writestr(
            "META-INF/container.xml",
            container_xml,
        )
        epub.writestr(
            "OEBPS/content.opf",
            package_xml,
        )
        epub.writestr(
            "OEBPS/chapter1.xhtml",
            chapter_xhtml,
        )

    return buffer.getvalue()

class ResourceFileValidationTests(SimpleTestCase):

    def test_valid_pdf_file(self):
        uploaded_file = SimpleUploadedFile(
            "book.pdf",
            create_valid_pdf(),
            content_type="application/pdf"
        )

        result = validate_resource_file(uploaded_file)

        self.assertEqual(result.name, "book.pdf")

    def test_valid_epub_file(self):
        uploaded_file = SimpleUploadedFile(
            "book.epub",
            create_valid_epub(),
            content_type="application/epub+zip"
        )

        result = validate_resource_file(uploaded_file)

        self.assertEqual(result.name, "book.epub")

    def test_invalid_file_extension(self):
        uploaded_file = SimpleUploadedFile(
            "book.txt",
            b"Some text",
            content_type="text/plain"
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded_file)

    def test_file_larger_than_50_mb(self):
        uploaded_file = SimpleUploadedFile(
            "large.pdf",
            b"x" * (MAX_FILE_SIZE + 1),
            content_type="application/pdf"
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded_file)

    def test_fake_pdf_file_is_rejected(self):
        uploaded_file = SimpleUploadedFile(
            "fake.pdf",
            b"This is not a real PDF file.",
            content_type="application/pdf"
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded_file)


class ResourceHashTests(SimpleTestCase):

    def test_same_content_produces_same_hash(self):
        content = create_valid_pdf()

        file_one = SimpleUploadedFile("one.pdf", content)
        file_two = SimpleUploadedFile("two.pdf", content)

        hash_one = calculate_file_hash(file_one)
        hash_two = calculate_file_hash(file_two)

        self.assertEqual(hash_one, hash_two)

    def test_different_content_produces_different_hash(self):
        file_one = SimpleUploadedFile(
            "one.pdf",
            create_valid_pdf()
        )

        file_two = SimpleUploadedFile(
            "two.pdf",
            create_valid_pdf() + b"different"
        )

        hash_one = calculate_file_hash(file_one)
        hash_two = calculate_file_hash(file_two)

        self.assertNotEqual(hash_one, hash_two)


class DuplicateResourceTests(TestCase):

    def setUp(self):
        self.user = User.objects.create_user(
            username="duplicate_test_user",
            email="duplicate@example.com",
            password="test-password-123"
        )

        self.category = Category.objects.create(
            name="Test Category",
            slug="test-category"
        )

        self.publisher = Publisher.objects.create(
            name="Test Publisher"
        )

        existing_file = SimpleUploadedFile(
            "existing.pdf",
            create_valid_pdf()
        )

        existing_hash = calculate_file_hash(existing_file)

        self.existing_resource = DigitalResource.objects.create(
            title="Existing Resource",
            publisher=self.publisher,
            category=self.category,
            publication_year=2024,
            calendar_type="gregorian",
            language="en",
            file_path="resources/existing.pdf",
            file_type=DigitalResource.FileType.PDF,
            file_size=existing_file.size,
            file_hash=existing_hash,
            status=DigitalResource.Status.PUBLISHED,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.user
        )

    def test_duplicate_file_is_rejected(self):
        duplicate_file = SimpleUploadedFile(
            "duplicate.pdf",
            create_valid_pdf(),
            content_type="application/pdf"
        )

        new_resource = DigitalResource(
            title="Duplicate Resource",
            publisher=self.publisher,
            category=self.category,
            publication_year=2024,
            calendar_type="gregorian",
            language="en",
            file_type=DigitalResource.FileType.PDF,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.user
        )

        with self.assertRaises(ValidationError):
            save_resource_file(new_resource, duplicate_file)

    def test_replacing_file_with_another_resources_file_is_rejected(self):
        replacement_resource = DigitalResource.objects.create(
            title="Resource To Replace",
            publisher=self.publisher,
            category=self.category,
            publication_year=2024,
            calendar_type="gregorian",
            language="en",
            file_path="resources/replacement.pdf",
            file_type=DigitalResource.FileType.PDF,
            file_size=100,
            file_hash="f" * 64,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.user
        )

        duplicate_file = SimpleUploadedFile(
            "duplicate.pdf",
            create_valid_pdf(),
            content_type="application/pdf"
        )

        with self.assertRaises(ValidationError):
            save_resource_file(
                replacement_resource,
                duplicate_file,
                exclude_resource_id=replacement_resource.pk,
            )


class ResourceAPITests(APITestCase):
    def assert_event(self, resource, action):
        event = AuditLog.objects.get(
            target_entity=resource._meta.db_table, target_id=resource.pk
        )
        self.assertEqual(event.actor, self.librarian)
        self.assertEqual(event.action_type, action)

    def test_only_successful_policy_changes_are_logged(self):
        self.client.force_authenticate(user=self.librarian)
        resource = self.published_resource
        url = reverse("resource-detail", kwargs={"pk": resource.pk})
        policy = DigitalResource.AccessPolicy
        original = resource.access_policy
        changed = policy.MEMBERS if original == policy.PUBLIC else policy.PUBLIC
        version = resource.version
        for value, expected, code in [
            (original, version, 200),
            (changed, version, 409),
            (changed, version + 1, 200),
        ]:
            response = self.client.patch(
                url, {"access_policy": value, "version": expected}, format="json"
            )
            self.assertEqual(response.status_code, code, response.data)
            if expected == version:
                self.assertFalse(AuditLog.objects.exists())
        self.assert_event(resource, "resource.access_policy_changed")


    def setUp(self):
        self.member = User.objects.create_user(
            username="test_member",
            email="member@example.com",
            password="test-password-123",
            role=User.Role.MEMBER,
            account_status=User.AccountStatus.ACTIVE
        )

        self.librarian = User.objects.create_user(
            username="test_librarian",
            email="librarian@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE
        )

        self.category = Category.objects.create(
            name="Programming",
            slug="programming"
        )

        self.publisher = Publisher.objects.create(
            name="Test Publisher"
        )

        self.author = Author.objects.create(
            name="Test Author"
        )

        self.published_resource = self.create_resource(
            title="Published Book",
            file_hash="a" * 64,
            status=DigitalResource.Status.PUBLISHED
        )

        self.draft_resource = self.create_resource(
            title="Draft Book",
            file_hash="b" * 64,
            status=DigitalResource.Status.DRAFT
        )

        self.list_url = reverse("resource-list-create")
        self.draft_url = reverse("resource-draft-create")

    def create_resource(self, title, file_hash, status):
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
            file_hash=file_hash,
            status=status,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.librarian
        )

    def attach_valid_file(self, resource):
        """
        Attach a real PDF to a resource so the publish endpoint
        can verify that the file exists in storage.
        """
        content = create_valid_pdf()

        uploaded_file = SimpleUploadedFile(
            "publish_test.pdf",
            content,
            content_type="application/pdf"
        )

        resource.file_hash = calculate_file_hash(uploaded_file)
        resource.file_type = DigitalResource.FileType.PDF
        resource.file_size = len(content)

        resource.file_path.save(
            "publish_test.pdf",
            ContentFile(content),
            save=False
        )

        resource.save()

        return resource

    # ---------------------------------------------------------
    # Existing resource API tests
    # ---------------------------------------------------------

    def test_anonymous_user_sees_only_published_resources(self):
        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)

        returned_ids = [
            item["id"] for item in response.data["results"]
        ]

        self.assertIn(self.published_resource.id, returned_ids)
        self.assertNotIn(self.draft_resource.id, returned_ids)

    def test_member_sees_only_published_resources(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)

        returned_ids = [
            item["id"] for item in response.data["results"]
        ]

        self.assertIn(self.published_resource.id, returned_ids)
        self.assertNotIn(self.draft_resource.id, returned_ids)

    def test_librarian_can_see_draft_resources(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)

        returned_ids = [
            item["id"] for item in response.data["results"]
        ]

        self.assertIn(self.draft_resource.id, returned_ids)

    def test_member_cannot_create_resource(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.post(self.list_url, {})

        self.assertEqual(response.status_code, 403)

    def test_inactive_librarian_cannot_create_resource(self):
        inactive_librarian = User.objects.create_user(
            username="inactive_librarian",
            email="inactive@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.INACTIVE
        )

        self.client.force_authenticate(user=inactive_librarian)

        response = self.client.post(self.list_url, {})

        self.assertEqual(response.status_code, 403)

    def test_blocked_librarian_cannot_create_resource(self):
        blocked_librarian = User.objects.create_user(
            username="blocked_librarian",
            email="blocked@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.BLOCKED
        )

        self.client.force_authenticate(user=blocked_librarian)

        response = self.client.post(self.list_url, {})

        self.assertEqual(response.status_code, 403)

    def test_librarian_can_view_draft_resource_detail(self):
        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.draft_resource.id}
        )

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)

    def test_member_cannot_view_draft_resource_detail(self):
        self.client.force_authenticate(user=self.member)

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.draft_resource.id}
        )

        response = self.client.get(url)

        self.assertEqual(response.status_code, 404)

    def test_resource_list_is_paginated(self):
        for number in range(12):
            self.create_resource(
                title=f"Extra Book {number}",
                file_hash=f"{number + 10:064x}",
                status=DigitalResource.Status.PUBLISHED
            )

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)
        self.assertIn("count", response.data)
        self.assertIn("results", response.data)
        self.assertEqual(len(response.data["results"]), 10)

    def test_librarian_can_create_resource_with_pdf(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                self.client.force_authenticate(
                    user=self.librarian
                )

                uploaded_file = SimpleUploadedFile(
                    "original_book.pdf",
                    create_valid_pdf(),
                    content_type="application/pdf"
                )

                response = self.client.post(
                    self.list_url,
                    {
                        "title": "New Test Book",
                        "publisher": self.publisher.id,
                        "category": self.category.id,
                        "authors": [self.author.id],
                        "publication_year": 2025,
                        "calendar_type": "gregorian",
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

                self.assertEqual(resource.authors.count(), 1)
                self.assertEqual(
                    resource.authors.first(),
                    self.author
                )

                self.assertTrue(resource.file_hash)
                self.assertEqual(len(resource.file_hash), 64)

                self.assertTrue(
                    os.path.exists(resource.file_path.path)
                )

                self.assertNotEqual(
                    os.path.basename(resource.file_path.name),
                    "original_book.pdf"
                )

    # ---------------------------------------------------------
    # New test: immediate publication during resource creation
    # ---------------------------------------------------------

    def test_librarian_can_create_resource_directly_as_published(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                self.client.force_authenticate(
                    user=self.librarian
                )

                uploaded_file = SimpleUploadedFile(
                    "published_book.pdf",
                    create_valid_pdf(),
                    content_type="application/pdf"
                )

                response = self.client.post(
                    self.list_url,
                    {
                        "title": "Immediately Published Book",
                        "publisher": self.publisher.id,
                        "category": self.category.id,
                        "authors": [self.author.id],
                        "publication_year": 2025,
                        "calendar_type": "gregorian",
                        "language": "en",
                        "file_path": uploaded_file,
                        "access_policy": "public",
                        "status": "published",
                    },
                    format="multipart"
                )

                self.assertEqual(
                    response.status_code,
                    201,
                    response.data
                )

                resource = DigitalResource.objects.get(
                    title="Immediately Published Book"
                )

                self.assertEqual(
                    resource.status,
                    DigitalResource.Status.PUBLISHED
                )

                self.assertEqual(
                    resource.authors.count(),
                    1
                )

                self.assertTrue(resource.file_hash)
                self.assertEqual(len(resource.file_hash), 64)

                self.assertTrue(
                    os.path.exists(resource.file_path.path)
                )
                self.assert_event(resource, "resource.published")

    def test_direct_publication_requires_explicit_language_and_access_policy(self):
        self.client.force_authenticate(user=self.librarian)
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            for missing in ("language", "access_policy"):
                with self.subTest(missing=missing):
                    data = {
                        "title": "Missing metadata",
                        "category": self.category.pk,
                        "language": "en",
                        "access_policy": "public",
                        "file_path": SimpleUploadedFile("book.pdf", create_valid_pdf(), "application/pdf"),
                        "status": "published",
                    }
                    del data[missing]
                    response = self.client.post(self.list_url, data, format="multipart")
                    self.assertEqual(response.status_code, 400, response.data)
                    self.assertEqual(response.data["code"], "resource_validation_failed")
                    self.assertEqual(set(response.data["errors"]), {missing})
                    self.assertFalse(DigitalResource.objects.filter(title=data["title"]).exists())
                    self.assertFalse(any(files for _, _, files in os.walk(root)))
                    self.assertFalse(AuditLog.objects.exists())

    def test_draft_without_metadata_must_be_completed_before_publication(self):
        self.client.force_authenticate(user=self.librarian)
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            draft = self.client.post(self.draft_url, {
                "title": "Incomplete draft",
                "category": self.category.pk,
                "file_path": SimpleUploadedFile("book.pdf", create_valid_pdf(), "application/pdf"),
            }, format="multipart")
            self.assertEqual(draft.status_code, 201, draft.data)
            self.assertEqual(draft.data["language"], "")
            pk = draft.data["id"]
            publish_url = reverse("resource-publish", args=[pk])
            result = self.client.post(publish_url, {"version": draft.data["version"]})
            self.assertEqual(result.status_code, 400, result.data)
            self.assertEqual(set(result.data["errors"]), {"language", "access_policy"})
            updated = self.client.patch(reverse("resource-detail", args=[pk]), {
                "language": "fa", "access_policy": "members", "version": draft.data["version"],
            }, format="json")
            self.assertEqual(updated.status_code, 200, updated.data)
            result = self.client.post(publish_url, {"version": updated.data["version"]})
            self.assertEqual(result.status_code, 200, result.data)

    def test_published_metadata_cannot_be_cleared(self):
        self.client.force_authenticate(user=self.librarian)
        book = self.published_resource
        url = reverse("resource-detail", args=[book.pk])
        original = (book.language, book.access_policy, book.version)
        for method in ("patch", "put"):
            for field in ("language", "access_policy"):
                for value, encoding in (("", "json"), ("   ", "json"), (None, "json"), ("", "multipart")):
                    with self.subTest(method=method, field=field, value=value, encoding=encoding):
                        result = getattr(self.client, method)(
                            url, {field: value, "version": book.version}, format=encoding,
                        )
                        self.assertEqual(result.status_code, 400, result.data)
                        self.assertIn(field, result.data["errors"])
                        book.refresh_from_db()
                        self.assertEqual((book.language, book.access_policy, book.version), original)
                        self.assertFalse(AuditLog.objects.exists())

    def test_unrelated_patch_preserves_published_metadata(self):
        self.client.force_authenticate(user=self.librarian)
        book = self.published_resource
        result = self.client.patch(reverse("resource-detail", args=[book.pk]), {
            "description": "Revised", "version": book.version,
        }, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["language"], book.language)
        self.assertEqual(result.data["access_policy"], book.access_policy)

    def test_member_cannot_archive_resource(self):
        self.client.force_authenticate(user=self.member)

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.published_resource.id}
        )

        response = self.client.delete(url)

        self.assertEqual(response.status_code, 403)

        self.published_resource.refresh_from_db()

        self.assertEqual(
            self.published_resource.status,
            DigitalResource.Status.PUBLISHED
        )

    def test_librarian_can_archive_resource_without_deleting_file(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                resource = self.published_resource

                resource.file_path.save(
                    "archive_test.pdf",
                    ContentFile(create_valid_pdf()),
                    save=True
                )

                stored_file_name = resource.file_path.name

                self.client.force_authenticate(
                    user=self.librarian
                )

                url = reverse(
                    "resource-detail",
                    kwargs={"pk": resource.id}
                )

                response = self.client.delete(url, {"version": resource.version}, format="json")

                self.assertEqual(response.status_code, 200)

                resource.refresh_from_db()

                self.assertEqual(
                    resource.status,
                    DigitalResource.Status.ARCHIVED
                )

                self.assertTrue(
                    resource.file_path.storage.exists(stored_file_name)
                )
                self.assert_event(resource, "resource.archived")

    def test_already_archived_resource_cannot_be_archived_again(self):
        archived_resource = self.create_resource(
            title="Already Archived Book",
            file_hash="c" * 64,
            status=DigitalResource.Status.ARCHIVED
        )

        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-detail",
            kwargs={"pk": archived_resource.id}
        )

        response = self.client.delete(url, {"version": archived_resource.version}, format="json")

        self.assertEqual(response.status_code, 400)

        archived_resource.refresh_from_db()

        self.assertEqual(
            archived_resource.status,
            DigitalResource.Status.ARCHIVED
        )

    # ---------------------------------------------------------
    # Draft creation API tests
    # ---------------------------------------------------------

    def test_librarian_can_create_empty_draft(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.post(
            self.draft_url,
            {},
            format="json"
        )

        self.assertEqual(response.status_code, 201)

        draft = DigitalResource.objects.get(
            id=response.data["id"]
        )

        self.assertEqual(
            draft.status,
            DigitalResource.Status.DRAFT
        )
        self.assertEqual(draft.created_by, self.librarian)
        self.assertEqual(draft.title, "")
        self.assertIsNone(draft.category)
        self.assertIsNone(draft.publisher)
        self.assertFalse(draft.file_path)

    def test_librarian_can_create_draft_with_partial_information(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.post(
            self.draft_url,
            {
                "title": "My Incomplete Book",
                "language": "en",
            },
            format="json"
        )

        self.assertEqual(response.status_code, 201)

        draft = DigitalResource.objects.get(
            id=response.data["id"]
        )

        self.assertEqual(draft.title, "My Incomplete Book")
        self.assertEqual(draft.language, "en")
        self.assertEqual(
            draft.status,
            DigitalResource.Status.DRAFT
        )

    def test_member_cannot_create_draft(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.post(
            self.draft_url,
            {},
            format="json"
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            DigitalResource.objects.filter(
                created_by=self.member
            ).count(),
            0
        )

    def test_draft_status_cannot_be_overridden_by_request_data(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.post(
            self.draft_url,
            {
                "title": "Draft Status Test",
                "status": "published",
            },
            format="json"
        )

        self.assertEqual(response.status_code, 201)

        draft = DigitalResource.objects.get(
            id=response.data["id"]
        )

        self.assertEqual(
            draft.status,
            DigitalResource.Status.DRAFT
        )

    # ---------------------------------------------------------
    # Resource update API tests
    # ---------------------------------------------------------

    def test_librarian_can_update_resource_with_patch(self):
        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.draft_resource.id}
        )

        response = self.client.patch(
            url,
            {
                "version": self.draft_resource.version,
                "title": "Updated Draft Title",
            },
            format="json"
        )

        self.assertEqual(response.status_code, 200)

        self.draft_resource.refresh_from_db()

        self.assertEqual(
            self.draft_resource.title,
            "Updated Draft Title"
        )

    def test_patch_preserves_fields_not_in_request(self):
        original_language = self.draft_resource.language
        original_category = self.draft_resource.category_id
        original_publisher = self.draft_resource.publisher_id

        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.draft_resource.id}
        )

        response = self.client.patch(
            url,
            {
                "version": self.draft_resource.version,
                "title": "Only Title Changed",
            },
            format="json"
        )

        self.assertEqual(response.status_code, 200)

        self.draft_resource.refresh_from_db()

        self.assertEqual(
            self.draft_resource.title,
            "Only Title Changed"
        )
        self.assertEqual(
            self.draft_resource.language,
            original_language
        )
        self.assertEqual(
            self.draft_resource.category_id,
            original_category
        )
        self.assertEqual(
            self.draft_resource.publisher_id,
            original_publisher
        )

    # ---------------------------------------------------------
    # New test: published resource title cannot be cleared
    # ---------------------------------------------------------

    def test_patch_cannot_clear_title_of_published_resource(self):
        self.client.force_authenticate(user=self.librarian)

        resource = self.published_resource
        original_title = resource.title

        url = reverse(
            "resource-detail",
            kwargs={"pk": resource.id}
        )

        response = self.client.patch(
            url,
            {
                "version": resource.version,
                "title": "",
            },
            format="json"
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("title", response.data["errors"])

        resource.refresh_from_db()

        self.assertEqual(resource.title, original_title)
        self.assertEqual(
            resource.status,
            DigitalResource.Status.PUBLISHED
        )

    # ---------------------------------------------------------
    # New test: published resource category cannot be removed
    # ---------------------------------------------------------

    def test_patch_cannot_remove_category_from_published_resource(self):
        self.client.force_authenticate(user=self.librarian)

        resource = self.published_resource
        original_category_id = resource.category_id

        url = reverse(
            "resource-detail",
            kwargs={"pk": resource.id}
        )

        response = self.client.patch(
            url,
            {
                "version": resource.version,
                "category": None,
            },
            format="json"
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("category", response.data["errors"])

        resource.refresh_from_db()

        self.assertEqual(
            resource.category_id,
            original_category_id
        )
        self.assertEqual(
            resource.status,
            DigitalResource.Status.PUBLISHED
        )

    def test_patch_with_stale_version_returns_conflict(self):
        self.client.force_authenticate(user=self.librarian)

        resource = self.draft_resource
        original_title = resource.title
        original_version = resource.version

        stale_version = original_version + 1

        url = reverse(
            "resource-detail",
            kwargs={"pk": resource.id}
        )

        response = self.client.patch(
            url,
            {
                "title": "Should Not Be Saved",
                "version": stale_version,
            },
            format="json"
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            response.data["code"],
            "version_conflict"
        )

        resource.refresh_from_db()

        self.assertEqual(resource.title, original_title)
        self.assertEqual(resource.version, original_version)

    def test_patch_with_current_version_updates_resource(self):
        self.client.force_authenticate(user=self.librarian)

        resource = self.draft_resource
        original_version = resource.version

        url = reverse(
            "resource-detail",
            kwargs={"pk": resource.id}
        )

        response = self.client.patch(
            url,
            {
                "title": "Updated With Current Version",
                "version": original_version,
            },
            format="json"
        )

        self.assertEqual(response.status_code, 200)

        resource.refresh_from_db()

        self.assertEqual(
            resource.title,
            "Updated With Current Version"
        )
        self.assertEqual(
            resource.version,
            original_version + 1
        )

    def test_librarian_can_replace_pdf_with_epub(self):
        self.client.force_authenticate(user=self.librarian)
        resource = self.draft_resource
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            self.attach_valid_file(resource)
            resource.refresh_from_db()
            old_name = resource.file_path.name
            storage = resource.file_path.storage
            version = resource.version
            content = create_valid_epub()
            upload = SimpleUploadedFile("replacement.epub", content, "application/epub+zip")

            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.patch(
                    reverse("resource-detail", kwargs={"pk": resource.pk}),
                    {"file_path": upload, "version": version},
                    format="multipart",
                )
                self.assertEqual(response.status_code, 200, response.data)
                self.assertTrue(storage.exists(old_name))

            resource.refresh_from_db()
            self.assertEqual(resource.version, version + 1)
            self.assertEqual(resource.file_type, DigitalResource.FileType.EPUB)
            self.assertEqual(resource.file_size, len(content))
            self.assertEqual(resource.file_hash, hashlib.sha256(content).hexdigest())
            with resource.file_path.open("rb") as saved:
                self.assertEqual(saved.read(), content)
            self.assertFalse(storage.exists(old_name))

    def test_replacing_file_with_another_resources_file_is_rejected(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                self.client.force_authenticate(user=self.librarian)

                resource = self.draft_resource

                existing_content = create_valid_pdf()
                existing_file = SimpleUploadedFile(
                    "existing.pdf",
                    existing_content,
                    content_type="application/pdf"
                )

                existing_hash = calculate_file_hash(existing_file)

                self.published_resource.file_hash = existing_hash
                self.published_resource.save(
                    update_fields=["file_hash"]
                )

                original_hash = resource.file_hash
                original_version = resource.version

                duplicate_file = SimpleUploadedFile(
                    "duplicate.pdf",
                    existing_content,
                    content_type="application/pdf"
                )

                url = reverse(
                    "resource-detail",
                    kwargs={"pk": resource.id}
                )

                response = self.client.patch(
                    url,
                    {
                        "version": resource.version,
                        "file_path": duplicate_file,
                    },
                    format="multipart"
                )

                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["errors"]["file_path"], ["This file has already been uploaded."])
                self.assertFalse(AuditLog.objects.filter(action_type="resource.file_replaced").exists())

                resource.refresh_from_db()

                self.assertEqual(resource.file_hash, original_hash)
                self.assertEqual(resource.version, original_version)

    def test_member_cannot_update_resource(self):
        self.client.force_authenticate(user=self.member)

        url = reverse(
            "resource-detail",
            kwargs={"pk": self.draft_resource.id}
        )

        response = self.client.patch(
            url,
            {
                "title": "Unauthorized Update",
            },
            format="json"
        )

        self.assertEqual(response.status_code, 403)

        self.draft_resource.refresh_from_db()

        self.assertEqual(
            self.draft_resource.title,
            "Draft Book"
        )

    def test_archived_resource_cannot_be_updated(self):
        archived_resource = self.create_resource(
            title="Archived Book",
            file_hash="d" * 64,
            status=DigitalResource.Status.ARCHIVED
        )

        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-detail",
            kwargs={"pk": archived_resource.id}
        )

        response = self.client.patch(
            url,
            {
                "version": archived_resource.version,
                "title": "Trying to Update Archived Book",
            },
            format="json"
        )

        self.assertEqual(response.status_code, 400)

        archived_resource.refresh_from_db()

        self.assertEqual(
            archived_resource.title,
            "Archived Book"
        )

    # ---------------------------------------------------------
    # Resource publishing API tests
    # ---------------------------------------------------------

    def test_librarian_can_publish_valid_draft(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                resource = self.draft_resource

                resource.title = "Ready to Publish"
                resource.category = self.category
                resource.publisher = self.publisher
                resource.language = "en"
                resource.access_policy = (
                    DigitalResource.AccessPolicy.PUBLIC
                )

                self.attach_valid_file(resource)

                self.client.force_authenticate(
                    user=self.librarian
                )

                url = reverse(
                    "resource-publish",
                    kwargs={"pk": resource.id}
                )

                response = self.client.post(url, {"version": resource.version}, format="json")

                self.assertEqual(response.status_code, 200)

                resource.refresh_from_db()

                self.assertEqual(
                    resource.status,
                    DigitalResource.Status.PUBLISHED
                )
                self.assert_event(resource, "resource.published")

    def test_member_cannot_publish_resource(self):
        self.client.force_authenticate(user=self.member)

        url = reverse(
            "resource-publish",
            kwargs={"pk": self.draft_resource.id}
        )

        response = self.client.post(url)

        self.assertEqual(response.status_code, 403)

        self.draft_resource.refresh_from_db()

        self.assertEqual(
            self.draft_resource.status,
            DigitalResource.Status.DRAFT
        )

    def test_resource_with_missing_information_cannot_be_published(self):
        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-publish",
            kwargs={"pk": self.draft_resource.id}
        )

        response = self.client.post(url, {"version": self.draft_resource.version}, format="json")

        self.assertEqual(response.status_code, 400)

        self.assertEqual(
            response.data["code"],
            "resource_validation_failed"
        )

        self.draft_resource.refresh_from_db()

        self.assertEqual(
            self.draft_resource.status,
            DigitalResource.Status.DRAFT
        )

    def test_archived_resource_cannot_be_published(self):
        archived_resource = self.create_resource(
            title="Archived Resource",
            file_hash="e" * 64,
            status=DigitalResource.Status.ARCHIVED
        )

        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-publish",
            kwargs={"pk": archived_resource.id}
        )

        response = self.client.post(url, {"version": archived_resource.version}, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["code"],
            "resource_archived"
        )

        archived_resource.refresh_from_db()

        self.assertEqual(
            archived_resource.status,
            DigitalResource.Status.ARCHIVED
        )

    def test_already_published_resource_cannot_be_published_again(self):
        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-publish",
            kwargs={"pk": self.published_resource.id}
        )

        response = self.client.post(url, {"version": self.published_resource.version}, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["code"],
            "resource_already_published"
        )

    def test_publishing_nonexistent_resource_returns_404(self):
        self.client.force_authenticate(user=self.librarian)

        url = reverse(
            "resource-publish",
            kwargs={"pk": 999999}
        )

        response = self.client.post(url)

        self.assertEqual(response.status_code, 404)


class SeedDataTests(TestCase):

    def run_seed_command(self):
        output = StringIO()
        call_command("seed_data", stdout=output)
        return output.getvalue()

    def test_seed_command_creates_expected_users_and_books(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                self.run_seed_command()

                self.assertEqual(
                    User.objects.filter(role=User.Role.ADMIN).count(),
                    1
                )

                self.assertEqual(
                    User.objects.filter(role=User.Role.LIBRARIAN).count(),
                    2
                )

                self.assertEqual(
                    User.objects.filter(role=User.Role.MEMBER).count(),
                    2
                )

                self.assertEqual(
                    DigitalResource.objects.count(),
                    5
                )

                admin = User.objects.get(
                    username="seed_admin"
                )

                self.assertTrue(admin.is_staff)
                self.assertTrue(admin.is_superuser)

                for username in [
                    "seed_librarian1",
                    "seed_librarian2",
                    "seed_member1",
                    "seed_member2",
                ]:
                    user = User.objects.get(username=username)
                    self.assertTrue(user.is_active)
                    self.assertTrue(user.has_usable_password())

                for resource in DigitalResource.objects.all():
                    self.assertTrue(resource.file_hash)
                    self.assertEqual(len(resource.file_hash), 64)
                    self.assertEqual(resource.authors.count(), 1)
                    self.assertTrue(
                        resource.file_path.storage.exists(
                            resource.file_path.name
                        )
                    )

    def test_seed_command_creates_unique_user_roles(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                self.run_seed_command()

                expected_users = {
                    "seed_admin": User.Role.ADMIN,
                    "seed_librarian1": User.Role.LIBRARIAN,
                    "seed_librarian2": User.Role.LIBRARIAN,
                    "seed_member1": User.Role.MEMBER,
                    "seed_member2": User.Role.MEMBER,
                }

                for username, expected_role in expected_users.items():
                    user = User.objects.get(username=username)
                    self.assertEqual(user.role, expected_role)

    def test_running_seed_command_twice_does_not_create_duplicates(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                self.run_seed_command()

                initial_user_count = User.objects.count()
                initial_resource_count = DigitalResource.objects.count()
                initial_category_count = Category.objects.count()
                initial_author_count = Author.objects.count()
                initial_publisher_count = Publisher.objects.count()

                self.run_seed_command()

                self.assertEqual(
                    User.objects.count(),
                    initial_user_count
                )

                self.assertEqual(
                    DigitalResource.objects.count(),
                    initial_resource_count
                )

                self.assertEqual(
                    Category.objects.count(),
                    initial_category_count
                )

                self.assertEqual(
                    Author.objects.count(),
                    initial_author_count
                )

                self.assertEqual(
                    Publisher.objects.count(),
                    initial_publisher_count
                )
