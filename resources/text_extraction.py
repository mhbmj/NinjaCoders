
import re
import unicodedata
from pathlib import Path
from zipfile import BadZipFile



class TextExtractionError(Exception):
    """Raised when a resource file cannot be read or contains no text."""

    def __init__(self, code, message):
        self.code = code
        super().__init__(message)


class ExtractionHeartbeatError(Exception):
    """Raised when the current extraction attempt is no longer valid."""


def normalize_extracted_text(text):
    """
    Normalize extracted text without changing the original stored file.
    Keep Persian half-spaces, but normalize whitespace and Unicode.
    """
    if not text:
        return ""

    text = unicodedata.normalize("NFC", text)

    text = text.replace("ي", "ی")
    text = text.replace("ى", "ی")
    text = text.replace("ك", "ک")

    # Remove Arabic diacritics.
    text = "".join(
        char
        for char in text
        if unicodedata.category(char) != "Mn"
    )

    # Normalize line endings and repeated whitespace.
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t\f\v]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)

    return text.strip()


def _send_heartbeat(heartbeat_callback):
    """
    Notify the extraction service that the current worker is still active.

    The callback may raise ExtractionHeartbeatError when the attempt
    has become stale or is no longer processing.
    """
    if heartbeat_callback is not None:
        heartbeat_callback()


def extract_pdf_text(file_object, heartbeat_callback=None):
    """Extract text from a text-based PDF."""
    from pypdf import PdfReader

    try:
        file_object.seek(0)
        reader = PdfReader(file_object)

        if reader.is_encrypted:
            try:
                result = reader.decrypt("")
            except Exception as exc:
                raise TextExtractionError(
                    "unreadable_file",
                    "فایل PDF رمزگذاری شده و قابل خواندن نیست.",
                ) from exc

            if not result:
                raise TextExtractionError(
                    "unreadable_file",
                    "فایل PDF رمزگذاری شده و قابل خواندن نیست.",
                )

        pages = []

        _send_heartbeat(heartbeat_callback)

        for page in reader.pages:
            try:
                page_text = page.extract_text() or ""
            except Exception as exc:
                raise TextExtractionError(
                    "extraction_failed",
                    "استخراج متن از صفحات PDF ناموفق بود.",
                ) from exc

            if page_text.strip():
                pages.append(page_text)

            _send_heartbeat(heartbeat_callback)

        text = normalize_extracted_text("\n\n".join(pages))

        if not text:
            raise TextExtractionError(
                "no_text",
                "متن قابل استخراجی در فایل PDF پیدا نشد.",
            )

        return text

    except (TextExtractionError, ExtractionHeartbeatError):
        raise
    except Exception as exc:
        raise TextExtractionError(
            "unreadable_file",
            "فایل PDF قابل خواندن نیست.",
        ) from exc
    finally:
        file_object.seek(0)


def extract_epub_text(file_object, heartbeat_callback=None):
    """Extract readable text from EPUB XHTML documents."""
    from bs4 import BeautifulSoup
    from ebooklib import ITEM_DOCUMENT, epub
    from ebooklib.exceptions import EpubException

    try:
        file_object.seek(0)
        book = epub.read_epub(file_object)

        sections = []

        _send_heartbeat(heartbeat_callback)

        for item in book.get_items_of_type(ITEM_DOCUMENT):
            # Navigation labels can exist even when every chapter is empty.
            if isinstance(item, epub.EpubNav):
                continue

            try:
                content = item.get_content()
                soup = BeautifulSoup(content, "html.parser")

                for element in soup(["script", "style", "noscript"]):
                    element.decompose()

                section_text = (soup.body or soup).get_text(separator=" ", strip=True)

                if section_text:
                    sections.append(section_text)

            except Exception as exc:
                raise TextExtractionError(
                    "extraction_failed",
                    "استخراج متن از بخش‌های EPUB ناموفق بود.",
                ) from exc

            _send_heartbeat(heartbeat_callback)

        text = normalize_extracted_text("\n\n".join(sections))

        if not text:
            raise TextExtractionError(
                "no_text",
                "متن قابل استخراجی در فایل EPUB پیدا نشد.",
            )

        return text

    except (TextExtractionError, ExtractionHeartbeatError):
        raise
    except (BadZipFile, EpubException, OSError, ValueError) as exc:
        raise TextExtractionError(
            "unreadable_file",
            "ساختار فایل EPUB قابل خواندن نیست.",
        ) from exc
    except Exception as exc:
        raise TextExtractionError(
            "extraction_failed",
            "پردازش فایل EPUB ناموفق بود.",
        ) from exc
    finally:
        file_object.seek(0)


def extract_resource_text(resource, heartbeat_callback=None):
    """
    Extract text from the current stored resource file.

    This function does not change processing status or save extracted text.
    The optional callback reports worker activity to the extraction service.
    """
    if not resource.file_path or not resource.file_path.name:
        raise TextExtractionError(
            "unreadable_file",
            "فایل منبع موجود نیست.",
        )

    if not resource.file_hash:
        raise TextExtractionError(
            "unreadable_file",
            "شناسه محتوای فایل موجود نیست.",
        )

    extension = Path(resource.file_path.name).suffix.lower()

    try:
        with resource.file_path.open("rb") as file_object:
            _send_heartbeat(heartbeat_callback)

            if extension == ".pdf" and resource.file_type == "pdf":
                return extract_pdf_text(
                    file_object,
                    heartbeat_callback=heartbeat_callback,
                )

            if extension == ".epub" and resource.file_type == "epub":
                return extract_epub_text(
                    file_object,
                    heartbeat_callback=heartbeat_callback,
                )

    except (TextExtractionError, ExtractionHeartbeatError):
        raise
    except FileNotFoundError as exc:
        raise TextExtractionError(
            "unreadable_file",
            "فایل منبع در فضای ذخیره‌سازی پیدا نشد.",
        ) from exc
    except OSError as exc:
        raise TextExtractionError(
            "storage_unavailable",
            "دسترسی به فایل در فضای ذخیره‌سازی امکان‌پذیر نیست.",
        ) from exc

    raise TextExtractionError(
        "unreadable_file",
        "نوع فایل منبع پشتیبانی نمی‌شود.",
    )
