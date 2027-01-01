
import tempfile
from io import BytesIO
from zipfile import ZIP_STORED, ZipFile

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse

from rest_framework.test import APITestCase

from .models import Category, DigitalResource


User = get_user_model()


def create_valid_pdf():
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


class OptionalResourceMetadataTests(APITestCase):

    def setUp(self):
        self.librarian = User.objects.create_user(
            username="optional_metadata_librarian",
            email="optional_librarian@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.category = Category.objects.create(
            name="Optional Metadata Test",
            slug="optional-metadata-test",
        )

        self.list_url = reverse("resource-list-create")

        self.client.force_authenticate(user=self.librarian)

    def test_resource_can_be_created_without_optional_metadata(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                uploaded_file = SimpleUploadedFile(
                    "optional_book.pdf",
                    create_valid_pdf(),
                    content_type="application/pdf",
                )

                response = self.client.post(
                    self.list_url,
                    {
                        "title": "Book Without Optional Metadata",
                        "category": self.category.id,
                        "language": "en",
                        "access_policy": "public",
                        "file_path": uploaded_file,
                    },
                    format="multipart",
                )

                self.assertEqual(response.status_code, 201)

                resource = DigitalResource.objects.get(
                    title="Book Without Optional Metadata"
                )

                self.assertIsNone(resource.publisher)
                self.assertIsNone(resource.publication_year)
                self.assertEqual(resource.authors.count(), 0)
                self.assertEqual(
                    resource.file_type,
                    DigitalResource.FileType.PDF,
                )

                self.assertNotIn("file_path", response.data)
                self.assertEqual(response.data["file_type"], "pdf")

    def test_epub_file_type_is_detected_automatically(self):
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                uploaded_file = SimpleUploadedFile(
                    "optional_book.epub",
                    create_valid_epub(),
                    content_type="application/epub+zip",
                )

                response = self.client.post(
                    self.list_url,
                    {
                        "title": "EPUB Without File Type Input",
                        "category": self.category.id,
                        "language": "en",
                        "access_policy": "public",
                        "file_path": uploaded_file,
                    },
                    format="multipart",
                )

                self.assertEqual(response.status_code, 201, response.data)

                resource = DigitalResource.objects.get(
                    title="EPUB Without File Type Input"
                )

                self.assertEqual(
                    resource.file_type,
                    DigitalResource.FileType.EPUB,
                )
                self.assertEqual(response.data["file_type"], "epub")
