
from pathlib import Path
from zipfile import BadZipFile, ZipFile

import filetype
from django.core.exceptions import ValidationError


MAX_FILE_SIZE = 50 * 1024 * 1024

ALLOWED_EXTENSIONS = {
    ".pdf": "application/pdf",
    ".epub": "application/epub+zip",
}


def validate_resource_file(uploaded_file):
    """
    Validate uploaded PDF and EPUB files.
    Checks extension, actual MIME type, file size,
    and basic file structure.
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

    # 3. Read actual file content
    uploaded_file.seek(0)
    file_content = uploaded_file.read()

    # 4. Detect actual MIME type from file content
    if extension == ".pdf":
        detected_type = filetype.guess(file_content)

        if (
            detected_type is None
            or detected_type.mime != expected_mime
        ):
            raise ValidationError(
                "The uploaded file is not a valid PDF file."
            )

        # Additional PDF signature check
        if not file_content.startswith(b"%PDF-"):
            raise ValidationError(
                "Invalid PDF file signature."
            )

    # 5. EPUB validation
    elif extension == ".epub":
        try:
            with ZipFile(uploaded_file) as epub_file:

                if "mimetype" not in epub_file.namelist():
                    raise ValidationError(
                        "The uploaded file is not a valid EPUB file."
                    )

                # EPUB specification requires mimetype
                # to be the first entry and stored without compression.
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
