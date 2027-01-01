
import hashlib
import tempfile
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .management.commands.seed_data import create_sample_pdf
from .models import (
    Author,
    Category,
    DigitalResource,
    ExtractedContent,
    Publisher,
)


User = get_user_model()


def create_valid_pdf():
    """ساخت فایل PDF آزمایشی قابل تشخیص توسط اعتبارسنج."""
    return b"%PDF-1.4\n" + (b"PDF test content\n" * 30)


def create_valid_epub(*bodies):
    """Build an EPUB with chapter titles in the navigation document."""
    from ebooklib import epub

    book = epub.EpubBook()
    book.set_identifier("extraction-test")
    book.set_title("سفرنامه")
    book.set_language("fa")
    chapters = []
    for index, body in enumerate(bodies or ("متن آزمایشی",), start=1):
        chapter = epub.EpubHtml(title=f"فصل {index}", file_name=f"{index}.xhtml", lang="fa")
        chapter.content = f"<html><head><title>{chapter.title}</title></head><body><p>{body}</p></body></html>"
        book.add_item(chapter)
        chapters.append(chapter)
    book.toc = chapters
    book.spine = chapters
    book.add_item(epub.EpubNav())
    book.add_item(epub.EpubNcx())

    buffer = BytesIO()
    epub.write_epub(buffer, book)
    return buffer.getvalue()


class SerializerExtractionIntegrationTests(APITestCase):

    def setUp(self):
        self.librarian = User.objects.create_user(
            username="extraction_librarian",
            email="extraction_librarian@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.category = Category.objects.create(
            name="Extraction Test Category",
            slug="extraction-test-category",
        )

        self.publisher = Publisher.objects.create(
            name="Extraction Test Publisher",
        )

        self.author = Author.objects.create(
            name="Extraction Test Author",
        )

        self.client.force_authenticate(user=self.librarian)

        self.list_url = reverse("resource-list-create")

    def create_resource_with_file(
        self,
        title,
        filename,
        content,
        content_type,
    ):
        uploaded_file = SimpleUploadedFile(
            filename,
            content,
            content_type=content_type,
        )

        response = self.client.post(
            self.list_url,
            {
                "title": title,
                "publisher": self.publisher.id,
                "category": self.category.id,
                "authors": [self.author.id],
                "publication_year": 2025,
                "calendar_type": "gregorian",
                "language": "en",
                "file_path": uploaded_file,
                "file_type": filename.rsplit(".", 1)[-1],
                "access_policy": "public",
                "status": "draft",
            },
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            201,
            response.data,
        )

        return DigitalResource.objects.get(
            pk=response.data["id"],
        )

    def test_pdf_upload_worker_and_content_search(self):
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            book = self.create_resource_with_file(
                "Sample book", "sample.pdf", create_sample_pdf("OrchardTestPhrase"), "application/pdf",
            )
            params = {"search": "OrchardTestPhrase"}
            self.assertEqual(self.client.get(self.list_url, params).data["count"], 0)
            call_command("process_extracted_content", once=True, limit=1)
            row = ExtractedContent.objects.get(resource=book)
            self.assertEqual(row.status, ExtractedContent.Status.READY)
            response = self.client.get(self.list_url, params)
            self.assertEqual(response.data["count"], 1)
            self.assertEqual(response.data["results"][0]["id"], book.pk)

    def test_epub_upload_worker_and_content_search(self):
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            book = self.create_resource_with_file(
                "سفرنامه", "journey.epub",
                create_valid_epub("آغاز سفر", "كِتاب‌های فيروزه‌ای"), "application/epub+zip",
            )
            published = self.client.post(
                reverse("resource-publish", kwargs={"pk": book.pk}), {"version": book.version},
            )
            self.assertEqual(published.status_code, 200, published.data)
            reader = User.objects.create_user(username="epub_reader", email="reader@example.test")
            self.client.force_authenticate(user=reader)
            params = {"search": "کتاب های فیروزه ای"}
            row = ExtractedContent.objects.get(resource=book)
            self.assertEqual(row.status, ExtractedContent.Status.PENDING)
            self.assertEqual(self.client.get(self.list_url, params).data["count"], 0)

            call_command("process_extracted_content", once=True, limit=1)
            row.refresh_from_db()
            self.assertEqual(row.status, ExtractedContent.Status.READY, row.error_code)
            self.assertIn("آغاز سفر", row.content)
            self.assertIn("کتاب‌های فیروزه‌ای", row.content)
            response = self.client.get(self.list_url, params)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data["count"], 1)
            self.assertEqual(response.data["results"][0]["id"], book.pk)

            self.client.force_authenticate(user=None)
            self.assertEqual(self.client.get(self.list_url, {"search": book.title}).data["count"], 1)
            hidden = self.client.get(self.list_url, params)
            self.assertEqual(hidden.data["count"], 0)
            self.assertEqual(hidden.data["results"], [])

    @patch("resources.ocr._reader")
    def test_scanned_book_retry_and_catalog_access(self, reader):
        from .test_ocr import image_epub

        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            original = image_epub().getvalue()
            book = self.create_resource_with_file(
                "اسکن", "scan.epub", original, "application/epub+zip",
            )
            published = self.client.post(
                reverse("resource-publish", args=[book.pk]), {"version": book.version},
            )
            self.assertEqual(published.status_code, 200, published.data)
            reader.return_value.read_many.side_effect = [[""], ["مختصات قطبی", "Polar coordinates"]]
            call_command("process_extracted_content", once=True, limit=1)
            row = ExtractedContent.objects.get(resource=book)
            self.assertEqual(row.status, ExtractedContent.Status.FAILED)
            self.assertEqual(row.error_code, "no_text")
            self.assertEqual(row.content, "")

            retry = self.client.post(
                reverse("resource-processing-retry", args=[book.pk]),
                {"attempt_id": str(row.attempt_id)}, format="json",
            )
            self.assertEqual(retry.status_code, 202, retry.data)
            call_command("process_extracted_content", once=True, limit=1)
            row.refresh_from_db()
            self.assertEqual(row.status, ExtractedContent.Status.READY, row.error_code)
            with book.file_path.open("rb") as file:
                self.assertEqual(file.read(), original)
            member = User.objects.create_user(username="scan_reader", email="scan@example.test")
            for user, expected in [(member, 1), (None, 0)]:
                self.client.force_authenticate(user=user)
                for phrase in ("مختصات قطبی", "Polar coordinates"):
                    response = self.client.get(self.list_url, {"search": phrase})
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.data["count"], expected)

    def test_epub_navigation_alone_is_not_searchable_content(self):
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            book = self.create_resource_with_file(
                "سفرنامه", "empty.epub", create_valid_epub("", ""), "application/epub+zip",
            )
            call_command("process_extracted_content", once=True, limit=1)
            row = ExtractedContent.objects.get(resource=book)
            self.assertEqual(row.status, ExtractedContent.Status.FAILED)
            self.assertEqual(row.error_code, "no_text")
            self.assertEqual(row.content, "")
            self.assertIsNone(row.indexed_at)
            response = self.client.get(self.list_url, {"search": book.title})
            self.assertEqual(response.data["results"][0]["id"], book.pk)

    def test_creating_resource_with_file_schedules_extraction(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                resource = self.create_resource_with_file(
                    title="New Extraction Book",
                    filename="new_book.pdf",
                    content=create_valid_pdf(),
                    content_type="application/pdf",
                )

                extracted = ExtractedContent.objects.get(
                    resource=resource,
                )

                self.assertEqual(
                    extracted.status,
                    ExtractedContent.Status.PENDING,
                )

                self.assertEqual(
                    extracted.file_hash,
                    resource.file_hash,
                )

                self.assertTrue(extracted.attempt_id)
                self.assertEqual(extracted.content, "")
                self.assertEqual(extracted.error_code, "")
                self.assertIsNone(extracted.indexed_at)

    def test_replacing_file_creates_new_extraction_attempt(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                resource = self.create_resource_with_file(
                    title="Book For Replacement",
                    filename="original.pdf",
                    content=create_valid_pdf(),
                    content_type="application/pdf",
                )

                original_attempt = ExtractedContent.objects.get(
                    resource=resource,
                )

                old_attempt_id = original_attempt.attempt_id

                original_attempt.status = ExtractedContent.Status.READY
                original_attempt.content = "متن فایل قبلی"
                original_attempt.error_code = ""
                original_attempt.indexed_at = timezone.now()
                original_attempt.save()

                resource.refresh_from_db()

                replacement_content = create_valid_epub()

                replacement_file = SimpleUploadedFile(
                    "replacement.epub",
                    replacement_content,
                    content_type="application/epub+zip",
                )

                url = reverse(
                    "resource-detail",
                    kwargs={"pk": resource.pk},
                )

                with self.captureOnCommitCallbacks(execute=True):
                    response = self.client.patch(
                        url,
                        {
                            "file_path": replacement_file,
                            "version": resource.version,
                        },
                        format="multipart",
                    )

                self.assertEqual(
                    response.status_code,
                    200,
                    response.data,
                )

                resource.refresh_from_db()

                extracted = ExtractedContent.objects.get(
                    resource=resource,
                )

                self.assertNotEqual(
                    extracted.attempt_id,
                    old_attempt_id,
                )

                self.assertEqual(
                    extracted.status,
                    ExtractedContent.Status.PENDING,
                )

                self.assertEqual(
                    extracted.file_hash,
                    hashlib.sha256(replacement_content).hexdigest(),
                )

                self.assertEqual(extracted.content, "")
                self.assertEqual(extracted.error_code, "")
                self.assertIsNone(extracted.indexed_at)

                self.assertEqual(
                    resource.file_type,
                    DigitalResource.FileType.EPUB,
                )

    def test_title_update_does_not_schedule_new_extraction(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                resource = self.create_resource_with_file(
                    title="Original Extraction Title",
                    filename="title_test.pdf",
                    content=create_valid_pdf(),
                    content_type="application/pdf",
                )

                extracted = ExtractedContent.objects.get(
                    resource=resource,
                )

                original_attempt_id = extracted.attempt_id
                original_file_hash = extracted.file_hash

                url = reverse(
                    "resource-detail",
                    kwargs={"pk": resource.pk},
                )

                response = self.client.patch(
                    url,
                    {
                        "title": "Updated Extraction Title",
                        "version": resource.version,
                    },
                    format="json",
                )

                self.assertEqual(
                    response.status_code,
                    200,
                    response.data,
                )

                resource.refresh_from_db()
                extracted.refresh_from_db()

                self.assertEqual(
                    resource.title,
                    "Updated Extraction Title",
                )

                self.assertEqual(
                    extracted.attempt_id,
                    original_attempt_id,
                )

                self.assertEqual(
                    extracted.file_hash,
                    original_file_hash,
                )

                self.assertEqual(
                    extracted.status,
                    ExtractedContent.Status.PENDING,
                )

    def test_storage_failure_preserves_previous_file_and_extraction(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                resource = self.create_resource_with_file(
                    title="Book With Storage Failure",
                    filename="preserved_original.pdf",
                    content=create_valid_pdf(),
                    content_type="application/pdf",
                )

                resource.refresh_from_db()

                old_file_name = resource.file_path.name
                old_file_hash = resource.file_hash
                old_file_type = resource.file_type
                old_file_size = resource.file_size

                old_file_storage = resource.file_path.storage

                extracted = ExtractedContent.objects.get(
                    resource=resource,
                )

                extracted.status = ExtractedContent.Status.READY
                extracted.content = "متن استخراج‌شده فایل قبلی"
                extracted.error_code = ""
                extracted.indexed_at = timezone.now()
                extracted.save()

                old_attempt_id = extracted.attempt_id
                old_indexed_at = extracted.indexed_at

                replacement_file = SimpleUploadedFile(
                    "replacement_failure.epub",
                    create_valid_epub(),
                    content_type="application/epub+zip",
                )

                url = reverse(
                    "resource-detail",
                    kwargs={"pk": resource.pk},
                )

                self.client.raise_request_exception = False

                with patch(
                    "resources.serializers.save_resource_file",
                    side_effect=OSError(
                        "Simulated storage failure"
                    ),
                ):
                    response = self.client.patch(
                        url,
                        {
                            "file_path": replacement_file,
                            "version": resource.version,
                        },
                        format="multipart",
                    )

                self.assertEqual(
                    response.status_code,
                    500,
                    getattr(response, "data", None),
                )

                resource.refresh_from_db()
                extracted.refresh_from_db()

                self.assertEqual(
                    resource.file_path.name,
                    old_file_name,
                )
                self.assertEqual(
                    resource.file_hash,
                    old_file_hash,
                )
                self.assertEqual(
                    resource.file_type,
                    old_file_type,
                )
                self.assertEqual(
                    resource.file_size,
                    old_file_size,
                )

                self.assertTrue(
                    old_file_storage.exists(old_file_name)
                )

                self.assertEqual(
                    extracted.attempt_id,
                    old_attempt_id,
                )
                self.assertEqual(
                    extracted.file_hash,
                    old_file_hash,
                )
                self.assertEqual(
                    extracted.status,
                    ExtractedContent.Status.READY,
                )
                self.assertEqual(
                    extracted.content,
                    "متن استخراج‌شده فایل قبلی",
                )
                self.assertEqual(
                    extracted.indexed_at,
                    old_indexed_at,
                )
                self.assertEqual(extracted.error_code, "")
