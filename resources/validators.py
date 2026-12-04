
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from django.core.exceptions import ValidationError


MAX_FILE_SIZE = 50 * 1024 * 1024

ALLOWED_EXTENSIONS = {
    ".pdf": "application/pdf",
    ".epub": "application/epub+zip",
}


def validate_resource_file(uploaded_file):
    """
    Validate uploaded PDF and EPUB files.
    Checks file extension, declared MIME type,
    actual file signature/content, and maximum size.
    """

    if not uploaded_file:
        raise ValidationError("No file was provided.")

    # 1. Check file size
    if uploaded_file.size > MAX_FILE_SIZE:
        raise ValidationError(
            "File size must not exceed 50 MB."
        )

    # 2. Check file extension
    extension = Path(uploaded_file.name).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise ValidationError(
            "Only PDF and EPUB files are allowed."
        )

    expected_mime = ALLOWED_EXTENSIONS[extension]

    # 3. Check declared MIME type
    if uploaded_file.content_type != expected_mime:
        raise ValidationError(
            "The uploaded file MIME type does not match its extension."
        )

    # 4. Check actual file content
    uploaded_file.seek(0)

    if extension == ".pdf":
        file_signature = uploaded_file.read(5)

        if file_signature != b"%PDF-":
            raise ValidationError(
                "The uploaded file is not a valid PDF file."
            )

    elif extension == ".epub":
        try:
            with ZipFile(uploaded_file) as epub_file:
                if "mimetype" not in epub_file.namelist():
                    raise ValidationError(
                        "The uploaded file is not a valid EPUB file."
                    )

                mimetype_content = epub_file.read("mimetype")

                if mimetype_content != b"application/epub+zip":
                    raise ValidationError(
                        "The uploaded file is not a valid EPUB file."
                    )

        except BadZipFile:
            raise ValidationError(
                "The uploaded file is not a valid EPUB file."
            )

    uploaded_file.seek(0)

    return uploaded_file
