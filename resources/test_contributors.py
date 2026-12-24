import tempfile

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import RequestFactory, override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from .admin import AuthorInline, TranslatorInline
from .models import Author, Category, DigitalResource, ResourceTranslator
from .tests import create_valid_pdf


class ContributorTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.staff = get_user_model().objects.create_superuser(
            username="staff", email="staff@example.com", role="ADMIN"
        )
        cls.category = Category.objects.create(name="Books", slug="books")
        cls.writer = Author.objects.create(name="Writer")
        cls.translator = Author.objects.create(name="مينا", is_author=False, is_translator=True)
        cls.both = Author.objects.create(name="مینا احمدی", is_translator=True)

    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        self.client.force_authenticate(self.staff)

    def create_book(self, **fields):
        data = dict(title="Example", category=self.category.pk, language="fa",
                    access_policy="public", file_path=SimpleUploadedFile("book.pdf", create_valid_pdf()))
        return self.client.post(reverse("resource-list-create"), {**data, **fields}, format="multipart")

    def test_role_lookups_and_intersection(self):
        for params, people in [
            ({"is_author": "true"}, [self.writer, self.both]),
            ({"is_translator": "true"}, [self.translator, self.both]),
            ({"is_author": "true", "is_translator": "true"}, [self.both]),
        ]:
            response = self.client.get(reverse("author-list"), params)
            rows = response.data if isinstance(response.data, list) else response.data["results"]
            self.assertEqual([row["id"] for row in rows], [person.pk for person in people])

    def test_invalid_filter(self):
        self.assertEqual(self.client.get(reverse("author-list"), {"is_author": "maybe"}).status_code, 400)

    def test_multiple_credits_metadata_and_search(self):
        response = self.create_book(authors=[self.writer.pk, self.both.pk],
                                    translators=[self.translator.pk, self.both.pk],
                                    page_count=345, original_language="en")
        self.assertEqual(response.status_code, 201, response.data)
        book = DigitalResource.objects.get(pk=response.data["id"])
        detail = self.client.get(reverse("resource-detail", args=[book.pk])).data
        self.assertEqual(detail["page_count"], 345)
        self.assertEqual(detail["original_language"], "en")
        for key, people in [("authors", [self.writer, self.both]), ("translators", [self.translator, self.both])]:
            self.assertCountEqual(detail[key], [{"id": p.pk, "name": p.name} for p in people])
        hits = self.client.get(reverse("resource-list-create"), {"search": "مینا"}).data
        self.assertEqual([r["id"] for r in hits["results"]], [book.pk])
        self.assertEqual(hits["count"], 1)

    def test_optional_metadata_and_page_constraint(self):
        response = self.create_book()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertIsNone(response.data["page_count"])
        self.assertIsNone(response.data["original_language"])
        self.assertEqual(response.data["translators"], [])
        with self.assertRaises(IntegrityError), transaction.atomic():
            DigitalResource.objects.filter(pk=response.data["id"]).update(page_count=0)

    def test_invalid_metadata_and_credit_roles(self):
        for key, value in [("page_count", 0), ("page_count", -1), ("page_count", "1.5"),
                           ("original_language", "invalid"), ("authors", [self.translator.pk]),
                           ("translators", [self.writer.pk])]:
            with self.subTest(key=key, value=value):
                response = self.create_book(**{key: value})
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn(key, response.data.get("errors", response.data))
        self.assertFalse(DigitalResource.objects.exists())

    def test_admin_role_choices_and_historical_credits(self):
        book = DigitalResource.objects.get(pk=self.create_book(translators=[self.translator.pk]).data["id"])
        request = RequestFactory().get("/")
        request.user = self.staff
        self.translator.is_translator = False
        self.translator.save()
        for inline, obj, people in [(AuthorInline, None, [self.writer, self.both]),
                                    (TranslatorInline, None, [self.both]),
                                    (TranslatorInline, book, [self.translator, self.both])]:
            form = inline(DigitalResource, admin.site).get_formset(request, obj).form
            self.assertCountEqual(form.base_fields["author"].queryset, people)
        with self.assertRaises(IntegrityError), transaction.atomic():
            ResourceTranslator.objects.create(resource=book, author=self.translator)
