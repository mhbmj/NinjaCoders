from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from .management.commands.seed_data import create_sample_pdf
from .models import DigitalResource


class ResourceSimilarityTests(APITestCase):
    def setUp(self):
        path = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=path))
        self.manager = get_user_model().objects.create_user("testlib", role="LIBRARIAN")
        self.client.force_authenticate(self.manager)
        self.path = "/api/resources/"
        self.original = self.client.post(self.path, {
            "title": "کتاب‌های فارسی", "isbn": "۹۷۸-۰-۱۲۳۴۵۶-۷۸-۹", "file_path": self.pdf("one"),
        }, format="multipart")
        self.assertEqual(self.original.status_code, 201)

    @staticmethod
    def pdf(label):
        return SimpleUploadedFile("item.pdf", create_sample_pdf(label), "application/pdf")

    def test_similar_title_and_isbn_need_confirmation_before_writing(self):
        data = {"title": " كتاب هاي فارسي ", "isbn": "9780123456789"}
        for path in (self.path, self.path + "drafts/"):
            response = self.client.post(path, {**data, "file_path": self.pdf("two")}, format="multipart")
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.data["code"], "similar_resource")
            self.assertEqual(response.data["matches"], ["title", "isbn"])
            self.assertEqual(DigitalResource.objects.count(), 1)
        response = self.client.post(self.path, {
            **data, "file_path": self.pdf("two"), "confirm_similar": "true",
        }, format="multipart")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertNotIn("confirm_similar", response.data)
        self.assertEqual(DigitalResource.objects.count(), 2)

    def test_self_and_blank_values_are_ignored_and_edits_preserve_version(self):
        for _ in range(2):
            self.assertEqual(self.client.post(self.path + "drafts/", {}, format="json").status_code, 201)
        first = self.path + str(self.original.data["id"]) + "/"
        response = self.client.patch(first, {"version": self.original.data["version"], "title": "كتاب هاي فارسي"}, format="json")
        self.assertEqual(response.status_code, 200)
        book = DigitalResource.objects.order_by("-pk").first()
        edit = self.path + str(book.pk) + "/"
        for key, value in (("title", "کتاب‌های فارسی"), ("isbn", "9780123456789")):
            response = self.client.patch(edit, {key: value, "version": book.version}, format="json")
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.data["matches"], [key])
        old_version = book.version
        book.refresh_from_db()
        self.assertEqual(book.version, old_version)
        data = {"isbn": "9780123456789", "version": old_version, "confirm_similar": True}
        self.assertEqual(self.client.patch(edit, data, format="json").status_code, 200)
        self.assertEqual(self.client.patch(edit, data, format="json").data["code"], "version_conflict")

    def test_duplicate_content_is_always_rejected(self):
        for flag in ("false", "true"):
            response = self.client.post(self.path, {
                "title": "کتاب‌های فارسی", "file_path": self.pdf("one"), "confirm_similar": flag,
            }, format="multipart")
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.data["code"], "validation_error")
            self.assertNotIn("file_path", response.data)
            self.assertEqual(response.data["errors"]["file_path"], ["This file has already been uploaded."])
        self.assertEqual(DigitalResource.objects.count(), 1)

    def test_invalid_uploads_share_the_field_error_envelope(self):
        for send, url in [
            (self.client.post, self.path),
            (self.client.post, self.path + "drafts/"),
            (self.client.patch, self.path + str(self.original.data["id"]) + "/"),
        ]:
            with self.subTest(path=url):
                response = send(url, {
                    "version": 1, "file_path": SimpleUploadedFile("broken.pdf", b"broken"),
                }, format="multipart")
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["code"], "validation_error")
                self.assertIsInstance(response.data["errors"]["file_path"], list)
                self.assertNotIn("file_path", response.data)

    def test_member_cannot_query_matches(self):
        self.client.force_authenticate(get_user_model().objects.create_user("member", email="m@test.org"))
        response = self.client.post(self.path, {"title": "کتاب‌های فارسی"}, format="json")
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("matches", response.data)
