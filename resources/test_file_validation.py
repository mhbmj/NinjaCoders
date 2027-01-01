
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase

from .validators import (
    MAX_FILE_SIZE,
    validate_resource_file,
)


def create_valid_pdf():
    return (
        b"%PDF-1.4\n"
        + (b"PDF test content\n" * 30)
    )


def create_valid_epub():
    buffer = BytesIO()

    container_xml = b"""<?xml version="1.0"?>
<container version="1.0"
    xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
    <rootfiles>
        <rootfile
            full-path="OEBPS/content.opf"
            media-type="application/oebps-package+xml"/>
    </rootfiles>
</container>
"""

    package_xml = b"""<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf"
         version="3.0"
         unique-identifier="book-id">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:identifier id="book-id">test-book</dc:identifier>
        <dc:title>Test Book</dc:title>
        <dc:language>en</dc:language>
    </metadata>
    <manifest>
        <item id="chapter1"
              href="chapter1.xhtml"
              media-type="application/xhtml+xml"/>
    </manifest>
    <spine>
        <itemref idref="chapter1"/>
    </spine>
</package>
"""

    chapter = b"""<?xml version="1.0"?>
<html xmlns="http://www.w3.org/1999/xhtml">
    <head><title>Chapter 1</title></head>
    <body><p>Valid EPUB content.</p></body>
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
            compress_type=ZIP_DEFLATED,
        )
        epub.writestr(
            "OEBPS/content.opf",
            package_xml,
            compress_type=ZIP_DEFLATED,
        )
        epub.writestr(
            "OEBPS/chapter1.xhtml",
            chapter,
            compress_type=ZIP_DEFLATED,
        )

    return buffer.getvalue()


def create_uploaded_file(name, content):
    return SimpleUploadedFile(
        name=name,
        content=content,
        content_type="application/octet-stream",
    )


def create_epub_with_changes(changes):
    """Build an EPUB archive with selected entries replaced."""
    buffer = BytesIO()

    original_entries = {
        "META-INF/container.xml": b"""<?xml version="1.0"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
    <rootfiles>
        <rootfile full-path="OEBPS/content.opf"
                  media-type="application/oebps-package+xml"/>
    </rootfiles>
</container>
""",
        "OEBPS/content.opf": b"""<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
    <metadata/>
    <manifest>
        <item id="chapter1" href="chapter1.xhtml"
              media-type="application/xhtml+xml"/>
    </manifest>
    <spine>
        <itemref idref="chapter1"/>
    </spine>
</package>
""",
        "OEBPS/chapter1.xhtml": b"<html><body><p>Chapter</p></body></html>",
    }

    original_entries.update(changes)

    with ZipFile(buffer, "w") as epub:
        epub.writestr(
            "mimetype",
            "application/epub+zip",
            compress_type=ZIP_STORED,
        )

        for name, content in original_entries.items():
            if content is not None:
                epub.writestr(name, content)

    return buffer.getvalue()


class ResourceFileValidationTests(SimpleTestCase):

    def test_valid_pdf_is_accepted(self):
        uploaded = create_uploaded_file(
            "book.pdf",
            create_valid_pdf(),
        )

        result = validate_resource_file(uploaded)

        self.assertIs(result, uploaded)
        self.assertEqual(uploaded.tell(), 0)

    def test_valid_epub_is_accepted(self):
        uploaded = create_uploaded_file(
            "book.epub",
            create_valid_epub(),
        )

        result = validate_resource_file(uploaded)

        self.assertIs(result, uploaded)
        self.assertEqual(uploaded.tell(), 0)

    def test_pdf_with_wrong_extension_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.txt",
            create_valid_pdf(),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_pdf_with_fake_content_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.pdf",
            b"This is not a PDF file.",
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_file_larger_than_limit_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.pdf",
            b"%PDF-" + b"A" * MAX_FILE_SIZE,
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_invalid_zip_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.epub",
            b"This is not a ZIP archive.",
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_wrong_mimetype_is_rejected(self):
        buffer = BytesIO()

        with ZipFile(buffer, "w") as epub:
            epub.writestr(
                "mimetype",
                "application/zip",
                compress_type=ZIP_STORED,
            )

        uploaded = create_uploaded_file(
            "book.epub",
            buffer.getvalue(),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_compressed_mimetype_is_rejected(self):
        buffer = BytesIO()

        with ZipFile(buffer, "w") as epub:
            epub.writestr(
                "mimetype",
                "application/epub+zip",
                compress_type=ZIP_DEFLATED,
            )

        uploaded = create_uploaded_file(
            "book.epub",
            buffer.getvalue(),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_without_container_is_rejected(self):
        buffer = BytesIO()

        with ZipFile(buffer, "w") as epub:
            epub.writestr(
                "mimetype",
                "application/epub+zip",
                compress_type=ZIP_STORED,
            )

        uploaded = create_uploaded_file(
            "book.epub",
            buffer.getvalue(),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_invalid_container_xml_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.epub",
            create_epub_with_changes({
                "META-INF/container.xml": b"<container>",
            }),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_without_package_file_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.epub",
            create_epub_with_changes({
                "OEBPS/content.opf": None,
            }),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_invalid_package_xml_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.epub",
            create_epub_with_changes({
                "OEBPS/content.opf": b"<package>",
            }),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_missing_chapter_is_rejected(self):
        uploaded = create_uploaded_file(
            "book.epub",
            create_epub_with_changes({
                "OEBPS/chapter1.xhtml": None,
            }),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_empty_spine_is_rejected(self):
        package_xml = b"""<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
    <metadata/>
    <manifest>
        <item id="chapter1" href="chapter1.xhtml"
              media-type="application/xhtml+xml"/>
    </manifest>
    <spine/>
</package>
"""

        uploaded = create_uploaded_file(
            "book.epub",
            create_epub_with_changes({
                "OEBPS/content.opf": package_xml,
            }),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_epub_with_unsafe_package_path_is_rejected(self):
        container_xml = b"""<?xml version="1.0"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
    <rootfiles>
        <rootfile full-path="../content.opf"
                  media-type="application/oebps-package+xml"/>
    </rootfiles>
</container>
"""

        uploaded = create_uploaded_file(
            "book.epub",
            create_epub_with_changes({
                "META-INF/container.xml": container_xml,
            }),
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

    def test_file_pointer_returns_to_start_after_validation_error(self):
        uploaded = create_uploaded_file(
            "book.epub",
            b"invalid archive",
        )

        with self.assertRaises(ValidationError):
            validate_resource_file(uploaded)

        self.assertEqual(uploaded.tell(), 0)
