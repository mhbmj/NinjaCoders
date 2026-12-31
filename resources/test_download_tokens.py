import tempfile

from django.contrib.auth import get_user_model
from django.core import signing
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from audit.models import ResourceActivityLog
from .downloads import TOKEN_SALT
from .models import DigitalResource


class DownloadTokenCompatibilityTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        self.reader = get_user_model().objects.create_user("reader", "reader@example.org")
        self.book = DigitalResource.objects.create(
            created_by=self.reader, status="published", access_policy="public", file_type="pdf"
        )
        self.book.file_path.save("internal.pdf", ContentFile(b"test document"))
        self.client.force_authenticate(self.reader)

    def download(self, payload):
        token = signing.dumps(payload, salt=TOKEN_SALT)
        return self.client.get(reverse("private-file-download"), {"token": token})

    def test_link_issued_before_the_change_still_works(self):
        token = signing.dumps([self.reader.pk, self.book.pk, self.book.version], salt=TOKEN_SALT)
        for _ in range(2):
            response = self.client.get(reverse("private-file-download"), {"token": token})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(b"".join(response.streaming_content), b"test document")
        self.assertEqual(ResourceActivityLog.objects.filter(activity_type="DOWNLOAD").count(), 1)

    def test_unexpected_token_structure_is_rejected(self):
        ids = [self.reader.pk, self.book.pk, self.book.version]
        for payload in (
            [], ids[:2], ids + ["not-a-uuid"], ids + [5], ids + ["x", "y"],
            ["a", "b", "c"], {"user": 1}, "text", 7, None,
        ):
            response = self.download(payload)
            self.assertEqual(response.status_code, 400, payload)
            self.assertEqual(response.data["code"], "invalid_token")
