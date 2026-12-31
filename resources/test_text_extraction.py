
from io import BytesIO
from zipfile import ZIP_STORED, ZipFile

from django.test import SimpleTestCase

from ebooklib import epub
from pypdf import PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from .text_extraction import (
    TextExtractionError,
    extract_epub_text,
    extract_pdf_text,
    normalize_extracted_text,
)


class TextNormalizationTests(SimpleTestCase):

    def test_normalizes_arabic_letters(self):
        text = "كتاب عربي ي"

        result = normalize_extracted_text(text)

        self.assertEqual(result, "کتاب عربی ی")

    def test_removes_arabic_diacritics(self):
        text = "کِتاب"

        result = normalize_extracted_text(text)

        self.assertEqual(result, "کتاب")

    def test_normalizes_repeated_whitespace(self):
        text = "سلام    دنیا\r\n\r\n\r\nخوبی"

        result = normalize_extracted_text(text)

        self.assertEqual(result, "سلام دنیا\n\nخوبی")

    def test_preserves_persian_half_space(self):
        text = "کتاب\u200cها"

        result = normalize_extracted_text(text)

        self.assertEqual(result, "کتاب\u200cها")

    def test_empty_text_returns_empty_string(self):
        self.assertEqual(normalize_extracted_text(""), "")


class TextExtractionTests(SimpleTestCase):

    @staticmethod
    def create_pdf(text):
        buffer = BytesIO()

        pdf = canvas.Canvas(buffer, pagesize=A4)
        pdf.drawString(100, 750, text)
        pdf.save()

        buffer.seek(0)
        return buffer

    @staticmethod
    def create_epub(text):
        book = epub.EpubBook()
        book.set_identifier("test-book")
        book.set_title("کتاب آزمایشی")
        book.set_language("fa")

        chapter = epub.EpubHtml(
            title="فصل اول",
            file_name="chapter.xhtml",
            lang="fa",
        )

        chapter.content = (
            "<html>"
            "<head><title>فصل اول</title></head>"
            "<body>"
            f"<h1>{text}</h1>"
            "<script>SHOULD_NOT_APPEAR</script>"
            "<style>SHOULD_NOT_APPEAR</style>"
            "</body>"
            "</html>"
        )

        book.add_item(chapter)
        book.add_item(epub.EpubNcx())
        book.add_item(epub.EpubNav())

        book.spine = ["nav", chapter]

        buffer = BytesIO()
        epub.write_epub(buffer, book)

        buffer.seek(0)
        return buffer

    @staticmethod
    def create_empty_epub():
        buffer = BytesIO()

        with ZipFile(buffer, "w") as archive:
            archive.writestr(
                "mimetype",
                "application/epub+zip",
                compress_type=ZIP_STORED,
            )

            archive.writestr(
                "META-INF/container.xml",
                '<?xml version="1.0"?>'
                '<container version="1.0" '
                'xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
                '<rootfiles>'
                '<rootfile full-path="content.opf" '
                'media-type="application/oebps-package+xml"/>'
                '</rootfiles>'
                '</container>',
            )

            archive.writestr(
                "content.opf",
                '<?xml version="1.0"?>'
                '<package xmlns="http://www.idpf.org/2007/opf" '
                'version="2.0" unique-identifier="bookid">'
                '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
                '<dc:title>Empty Book</dc:title>'
                '<dc:language>fa</dc:language>'
                '<dc:identifier id="bookid">empty-book</dc:identifier>'
                '</metadata>'
                '<manifest/>'
                '<spine/>'
                '</package>',
            )

        buffer.seek(0)
        return buffer

    def test_extracts_text_from_pdf(self):
        pdf = self.create_pdf("Hello PDF Extraction")

        result = extract_pdf_text(pdf)

        self.assertIn("Hello PDF Extraction", result)
        self.assertEqual(pdf.tell(), 0)

    def test_extracts_text_from_epub(self):
        epub_file = self.create_epub("سلام دنیای کتاب")

        result = extract_epub_text(epub_file)

        self.assertIn("سلام دنیای کتاب", result)
        self.assertNotIn("SHOULD_NOT_APPEAR", result)
        self.assertEqual(epub_file.tell(), 0)

    def test_pdf_without_text_raises_no_text(self):
        buffer = BytesIO()

        writer = PdfWriter()
        writer.add_blank_page(width=595, height=842)
        writer.write(buffer)
        buffer.seek(0)

        with self.assertRaises(TextExtractionError) as context:
            extract_pdf_text(buffer)

        self.assertEqual(context.exception.code, "no_text")

    def test_epub_without_text_raises_no_text(self):
        epub_file = self.create_empty_epub()

        with self.assertRaises(TextExtractionError) as context:
            extract_epub_text(epub_file)

        self.assertEqual(context.exception.code, "no_text")

    def test_invalid_pdf_raises_unreadable_file(self):
        invalid_pdf = BytesIO(b"This is not a PDF file")

        with self.assertRaises(TextExtractionError) as context:
            extract_pdf_text(invalid_pdf)

        self.assertEqual(context.exception.code, "unreadable_file")

    def test_invalid_epub_raises_unreadable_file(self):
        invalid_epub = BytesIO(b"This is not an EPUB file")

        with self.assertRaises(TextExtractionError) as context:
            extract_epub_text(invalid_epub)

        self.assertEqual(context.exception.code, "unreadable_file")
