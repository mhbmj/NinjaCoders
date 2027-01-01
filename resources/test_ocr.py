from io import BytesIO
from unittest.mock import patch

from django.test import SimpleTestCase
from ebooklib import epub
from PIL import Image, ImageDraw
from pypdf import PdfReader, PdfWriter

from . import ocr
from .management.commands.seed_data import create_sample_pdf
from .text_extraction import (
    ExtractionHeartbeatError,
    TextExtractionError,
    extract_epub_text,
    extract_pdf_text,
)


def scan():
    image = Image.new("L", (640, 800), 255)
    ImageDraw.Draw(image).text((40, 90), "Test page", fill=0, font_size=32)
    return image


def image_epub(native=""):
    image = BytesIO()
    scan().save(image, "PNG")
    book = epub.EpubBook()
    book.set_identifier("ocr-test")
    book.set_title("Test")
    book.set_language("fa")
    book.add_item(epub.EpubItem(
        uid="scan", file_name="img/scan 1.png", media_type="image/png", content=image.getvalue(),
    ))
    chapter = epub.EpubHtml(title="Page", file_name="text/page.xhtml")
    chapter.content = (
        f'<html><body>{native}<img src="../img/scan%201.png"/>'
        '<img src="https://example.org/scan.png"/></body></html>'
    )
    book.add_item(chapter)
    book.spine = [chapter]
    book.add_item(epub.EpubNav())
    data = BytesIO()
    epub.write_epub(data, book)
    return data


class OCRTests(SimpleTestCase):
    @patch("resources.ocr._reader")
    def test_scanned_epub_uses_local_images_and_normalization(self, reader):
        reader.return_value.read_many.return_value = ["كِتاب اسكن شده"]
        data = image_epub()
        self.assertEqual(extract_epub_text(data), "کتاب اسکن شده")
        reader.return_value.read_many.assert_called_once()
        self.assertEqual(data.tell(), 0)

    @patch("resources.ocr._reader")
    def test_pdf_only_ocr_pages_without_text(self, reader):
        reader.return_value.read_many.return_value = ["متن تصویر"]
        data = BytesIO()
        scan().convert("RGB").save(data, "PDF")
        writer = PdfWriter()
        writer.add_page(PdfReader(BytesIO(create_sample_pdf("NativePhrase"))).pages[0])
        writer.add_page(PdfReader(data).pages[0])
        result = BytesIO()
        writer.write(result)
        text = extract_pdf_text(result)
        self.assertEqual(text.count("NativePhrase"), 1)
        self.assertTrue(text.endswith("متن تصویر"))
        reader.return_value.read_many.assert_called_once()
        self.assertEqual(result.tell(), 0)

    @patch("resources.ocr._reader")
    def test_blank_or_decorative_images_are_skipped(self, reader):
        self.assertEqual(ocr.read_image(Image.new("L", (2500, 1))), "")
        self.assertEqual(ocr.read_image(Image.new("L", (640, 800), 255)), "")
        reader.assert_not_called()

    def test_missing_model_has_distinct_retryable_failure(self):
        with self.settings(OCR_MODEL_DIR="/missing-ocr-models"):
            with self.assertRaises(TextExtractionError) as exc:
                extract_epub_text(image_epub())
            self.assertEqual(exc.exception.code, "ocr_unavailable")

    @patch("resources.ocr._reader")
    def test_empty_ocr_output_is_not_success(self, reader):
        reader.return_value.read_many.return_value = ["  "]
        with self.assertRaises(TextExtractionError) as exc:
            extract_epub_text(image_epub())
        self.assertEqual(exc.exception.code, "no_text")

    def test_stale_attempt_stops_before_reading_image(self):
        with patch("resources.ocr.read_image") as read:
            callback = iter([None, None])

            def heartbeat():
                if next(callback, False) is False:
                    raise ExtractionHeartbeatError()

            with self.assertRaises(ExtractionHeartbeatError):
                extract_epub_text(image_epub(), heartbeat)
            read.assert_not_called()

    @patch("resources.ocr._reader")
    def test_native_epub_skips_illustrations(self, reader):
        self.assertEqual(extract_epub_text(image_epub("متن اصلی")), "متن اصلی")
        reader.assert_not_called()

    @patch("resources.ocr._reader")
    def test_double_page_is_read_right_to_left(self, reader):
        image = Image.new("L", (1600, 1000), 255)
        draw = ImageDraw.Draw(image)
        draw.rectangle((50, 50, 700, 950), fill=25)
        draw.rectangle((900, 50, 1550, 950), fill=55)
        reader.return_value.read_many.return_value = ["اول", "دوم"]
        self.assertEqual(ocr.read_image(image), "اول\nدوم")
        first, second = reader.return_value.read_many.call_args.args[0]
        self.assertEqual(first.getextrema()[0], 55)
        self.assertEqual(second.getextrema()[0], 25)
