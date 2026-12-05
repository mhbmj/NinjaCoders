
from pathlib import Path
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


def validate_resource_file(uploaded_file):
    """
    Validate uploaded PDF and EPUB files.
    Checks extension, actual MIME type, file size,
    and basic file structure.
    """

    if not uploaded_file:
        raise ValidationError("No file was provided.")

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
    file_content = uploaded_file.read()

    if extension == ".pdf":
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
                if "mimetype" not in epub_file.namelist():
                    raise ValidationError(
                        "The uploaded file is not a valid EPUB file."
                    )

                first_file = epub_file.infolist()[0]

                if (
                    first_file.filename != "mimetype"
                    or first_file.compress_type != 0
                ):
                    raise ValidationError(
                        "Invalid EPUB file structure."
                    )

                mimetype_content = epub_file.read("mimetype")

                if mimetype_content != b"application/epub+zip":
                    raise ValidationError(
                        "The uploaded file is not a valid EPUB file."
                    )

        except (BadZipFile, IndexError):
            raise ValidationError(
                "The uploaded file is not a valid EPUB file."
            )

    uploaded_file.seek(0)

    return uploaded_file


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
