
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

import filetype
from PIL import Image, UnidentifiedImageError
from django.core.exceptions import ValidationError


MAX_FILE_SIZE = 50 * 1024 * 1024
MAX_COVER_SIZE = 5 * 1024 * 1024

ALLOWED_EXTENSIONS = {
    ".pdf": "application/pdf",
    ".epub": "application/epub+zip",
}

ALLOWED_COVER_FORMATS = {
    ".jpg": "JPEG",
    ".jpeg": "JPEG",
    ".png": "PNG",
    ".webp": "WEBP",
}

EPUB_MIMETYPE = b"application/epub+zip"
EPUB_CONTAINER_PATH = "META-INF/container.xml"
EPUB_PACKAGE_MIME = "application/oebps-package+xml"


def _get_xml_local_name(tag):
    """Return an XML element name without its namespace."""
    return tag.rsplit("}", 1)[-1]


def _resolve_epub_path(base_path, relative_path):
    """Resolve an EPUB internal path without allowing directory traversal."""
    parsed_path = urlsplit(relative_path)

    if parsed_path.scheme or parsed_path.netloc:
        raise ValueError("External EPUB paths are not supported.")

    decoded_path = unquote(parsed_path.path)

    if not decoded_path or "\\" in decoded_path:
        raise ValueError("Invalid EPUB internal path.")

    path = PurePosixPath(decoded_path)

    if path.is_absolute() or ".." in path.parts:
        raise ValueError("Unsafe EPUB internal path.")

    if base_path:
        resolved = PurePosixPath(base_path).parent / path
    else:
        resolved = path

    normalized = PurePosixPath(resolved)

    if normalized.is_absolute() or ".." in normalized.parts:
        raise ValueError("Unsafe EPUB internal path.")

    return str(normalized)


def _validate_epub_structure(epub_file):
    """Validate the ZIP and package structure required by EPUB."""
    entries = epub_file.infolist()

    if not entries or entries[0].filename != "mimetype":
        raise ValidationError("Invalid EPUB file structure.")

    first_file = entries[0]

    if first_file.compress_type != 0:
        raise ValidationError("Invalid EPUB file structure.")

    if first_file.file_size != len(EPUB_MIMETYPE):
        raise ValidationError("Invalid EPUB MIME declaration.")

    if epub_file.read("mimetype") != EPUB_MIMETYPE:
        raise ValidationError("Invalid EPUB MIME declaration.")

    # Check the CRC of every archive entry.
    if epub_file.testzip() is not None:
        raise ValidationError("The EPUB archive is corrupted.")

    names = set(epub_file.namelist())

    if EPUB_CONTAINER_PATH not in names:
        raise ValidationError("The EPUB container file is missing.")

    try:
        container_root = ElementTree.fromstring(
            epub_file.read(EPUB_CONTAINER_PATH)
        )
    except ElementTree.ParseError as exc:
        raise ValidationError("Invalid EPUB container XML.") from exc

    rootfile = next(
        (
            element
            for element in container_root.iter()
            if _get_xml_local_name(element.tag) == "rootfile"
        ),
        None,
    )

    if rootfile is None:
        raise ValidationError("The EPUB package declaration is missing.")

    package_path = rootfile.attrib.get("full-path")
    package_media_type = rootfile.attrib.get("media-type")

    if not package_path or package_media_type != EPUB_PACKAGE_MIME:
        raise ValidationError("Invalid EPUB package declaration.")

    try:
        package_path = _resolve_epub_path("", package_path)
    except ValueError as exc:
        raise ValidationError("Invalid EPUB package path.") from exc

    if package_path not in names:
        raise ValidationError("The EPUB package file is missing.")

    try:
        package_root = ElementTree.fromstring(
            epub_file.read(package_path)
        )
    except ElementTree.ParseError as exc:
        raise ValidationError("Invalid EPUB package XML.") from exc

    if _get_xml_local_name(package_root.tag) != "package":
        raise ValidationError("Invalid EPUB package document.")

    manifest = next(
        (
            element
            for element in package_root
            if _get_xml_local_name(element.tag) == "manifest"
        ),
        None,
    )

    spine = next(
        (
            element
            for element in package_root
            if _get_xml_local_name(element.tag) == "spine"
        ),
        None,
    )

    if manifest is None or spine is None:
        raise ValidationError("The EPUB package is incomplete.")

    manifest_items = {}

    for item in manifest:
        if _get_xml_local_name(item.tag) != "item":
            continue

        item_id = item.attrib.get("id")
        item_href = item.attrib.get("href")

        if not item_id or not item_href:
            raise ValidationError("Invalid EPUB manifest entry.")

        try:
            resolved_path = _resolve_epub_path(package_path, item_href)
        except ValueError as exc:
            raise ValidationError("Invalid EPUB manifest path.") from exc

        manifest_items[item_id] = resolved_path

    spine_items = [
        item
        for item in spine
        if _get_xml_local_name(item.tag) == "itemref"
    ]

    if not spine_items:
        raise ValidationError("The EPUB reading order is empty.")

    for item in spine_items:
        item_id = item.attrib.get("idref")

        if not item_id or item_id not in manifest_items:
            raise ValidationError("Invalid EPUB reading order.")

        if manifest_items[item_id] not in names:
            raise ValidationError("An EPUB reading document is missing.")


def validate_resource_file(uploaded_file):
    """
    Validate uploaded PDF and EPUB files.
    Checks extension, actual MIME type, file size,
    and basic file structure.
    """

    if not uploaded_file:
        raise ValidationError("No file was provided.")

    try:
        if uploaded_file.size > MAX_FILE_SIZE:
            raise ValidationError(
                "File size must not exceed 50 MB."
            )

        extension = Path(uploaded_file.name).suffix.lower()

        if extension not in ALLOWED_EXTENSIONS:
            raise ValidationError(
                "Only PDF and EPUB files are allowed."
            )

        expected_mime = ALLOWED_EXTENSIONS[extension]

        uploaded_file.seek(0)

        if extension == ".pdf":
            file_content = uploaded_file.read()
            detected_type = filetype.guess(file_content)

            if (
                detected_type is None
                or detected_type.mime != expected_mime
            ):
                raise ValidationError(
                    "The uploaded file is not a valid PDF file."
                )

            if not file_content.startswith(b"%PDF-"):
                raise ValidationError(
                    "Invalid PDF file signature."
                )

        elif extension == ".epub":
            try:
                uploaded_file.seek(0)

                with ZipFile(uploaded_file) as epub_file:
                    _validate_epub_structure(epub_file)

            except ValidationError:
                raise
            except (
                BadZipFile,
                OSError,
                RuntimeError,
                EOFError,
                KeyError,
            ) as exc:
                raise ValidationError(
                    "The uploaded file is not a valid EPUB file."
                ) from exc

        return uploaded_file

    finally:
        uploaded_file.seek(0)


def validate_cover_image(uploaded_image):
    """
    Validate cover images by checking file size,
    extension, and actual image content.
    """

    if not uploaded_image:
        return uploaded_image

    if uploaded_image.size > MAX_COVER_SIZE:
        raise ValidationError(
            "Cover image size must not exceed 5 MB."
        )

    extension = Path(uploaded_image.name).suffix.lower()

    if extension not in ALLOWED_COVER_FORMATS:
        raise ValidationError(
            "Only JPEG, PNG, and WebP cover images are allowed."
        )

    expected_format = ALLOWED_COVER_FORMATS[extension]

    try:
        uploaded_image.seek(0)

        with Image.open(uploaded_image) as image:
            if image.format != expected_format:
                raise ValidationError(
                    "The image content does not match its file extension."
                )

            image.verify()

    except (
        UnidentifiedImageError,
        OSError,
        Image.DecompressionBombError,
    ):
        raise ValidationError(
            "The uploaded cover image is invalid or corrupted."
        )

    finally:
        uploaded_image.seek(0)

    return uploaded_image
