
from io import BytesIO

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase
from PIL import Image

from .validators import MAX_COVER_SIZE, validate_cover_image


def create_test_image(image_format="JPEG"):
    """Create a small valid image in memory."""
    buffer = BytesIO()
    image = Image.new("RGB", (100, 100), color="white")
    image.save(buffer, format=image_format)

    extension = {
        "JPEG": ".jpg",
        "PNG": ".png",
        "WEBP": ".webp",
    }[image_format]

    return SimpleUploadedFile(
        f"cover{extension}",
        buffer.getvalue(),
        content_type=f"image/{image_format.lower()}",
    )


class CoverImageValidationTests(SimpleTestCase):

    def test_accepts_valid_jpeg_image(self):
        image = create_test_image("JPEG")

        result = validate_cover_image(image)

        self.assertIs(result, image)

    def test_accepts_valid_png_image(self):
        image = create_test_image("PNG")

        result = validate_cover_image(image)

        self.assertIs(result, image)

    def test_accepts_valid_webp_image(self):
        image = create_test_image("WEBP")

        result = validate_cover_image(image)

        self.assertIs(result, image)

    def test_rejects_unsupported_extension(self):
        image = SimpleUploadedFile(
            "cover.gif",
            b"fake image content",
            content_type="image/gif",
        )

        with self.assertRaises(ValidationError):
            validate_cover_image(image)

    def test_rejects_invalid_image_content(self):
        image = SimpleUploadedFile(
            "cover.jpg",
            b"this is not a real image",
            content_type="image/jpeg",
        )

        with self.assertRaises(ValidationError):
            validate_cover_image(image)

    def test_rejects_extension_that_does_not_match_image_format(self):
        image = create_test_image("PNG")
        image.name = "cover.jpg"

        with self.assertRaises(ValidationError):
            validate_cover_image(image)

    def test_rejects_image_larger_than_maximum_size(self):
        image = SimpleUploadedFile(
            "large.jpg",
            b"x" * (MAX_COVER_SIZE + 1),
            content_type="image/jpeg",
        )

        with self.assertRaises(ValidationError):
            validate_cover_image(image)
