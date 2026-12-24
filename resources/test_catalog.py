from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Author, Category, DigitalResource, Publisher


class CatalogTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.url = reverse("resource-list-create")
        cls.creator = get_user_model().objects.create_user(username="catalog", role="LIBRARIAN")
        cls.parent = Category.objects.create(name="ادبیات", slug="literature")
        cls.child = Category.objects.create(name="داستان", slug="story", parent=cls.parent)
        cls.leaf = Category.objects.create(name="رمان", slug="novel", parent=cls.child)
        cls.other = Category.objects.create(name="علمی", slug="science")
        cls.publisher = Publisher.objects.create(name="نشر کیان")
        cls.first = cls.book(1, "كتاب‌های کوچک", cls.leaf, "en", 1402, "jalali")
        cls.first.authors.add(Author.objects.create(name="مينا"), Author.objects.create(name="مینا احمدی"))
        cls.second = cls.book(2, "اثر عربی", cls.child, "ar", 2023, "gregorian")
        cls.third = cls.book(3, "اثر فارسی", cls.parent, "fa", 1403, "jalali")
        cls.book(4, "اثر دیگر", cls.child, "ar", 2024, "gregorian", file_type="epub")
        cls.book(5, "اثر دیگر", cls.other, "en", 1401, None)
        cls.book(6, "کتاب", cls.leaf, "en", 1402, "jalali", access_policy="confidential")
        cls.book(7, "کتاب", cls.leaf, "en", 1402, "jalali", status="archived")
        cls.book(8, "کتاب", cls.leaf, "en", 1402, "jalali", status="draft")

    @classmethod
    def book(cls, n, title, category, language, year, calendar, **overrides):
        fields = dict(
            title=title, language=language, category=category, publication_year=year,
            calendar_type=calendar, created_by=cls.creator, file_type="pdf",
            description="عبارت نایاب", publisher=cls.publisher if n == 1 else None,
            file_path=f"resources/{n}.pdf", file_hash=f"{n:064x}", file_size=20,
            status="published", access_policy="public", isbn=f"978000000000{n}",
        )
        return DigitalResource.objects.create(**{**fields, **overrides})

    def ids(self, **params):
        response = self.client.get(self.url, params)
        self.assertEqual(response.status_code, 200, response.data)
        return [row["id"] for row in response.data["results"]]

    def test_persian_equivalents_and_spaces(self):
        for term in ["کتاب های کوچک", "  كتاب  هاي کوچک  ", "کتابهای کوچک", "کتاب‌های کوچک"]:
            with self.subTest(term=term):
                self.assertEqual(self.ids(search=term), [self.first.pk])

    def test_contributors_publisher_and_isbn(self):
        for term in ["مینا", "مينا", "نشر كيان", self.first.isbn]:
            self.assertEqual(self.ids(search=term), [self.first.pk])

    def test_description_and_category_are_not_search_terms(self):
        for term in ["عبارت نایاب", "رمان"]:
            self.assertEqual(self.ids(search=term), [])

    def test_or_within_and_across_filters(self):
        self.assertEqual(self.ids(
            category=[self.parent.pk, self.child.pk], language=["en", "ar", "en"],
            file_type="pdf", access_policy=["public", "members"],
        ), [self.first.pk, self.second.pk])

    def test_category_includes_all_descendants_even_with_cycles(self):
        self.parent.parent = self.leaf
        self.parent.save()
        self.assertEqual(len(self.ids(category=self.parent.pk)), 4)

    def test_hidden_resources_do_not_affect_counts(self):
        response = self.client.get(self.url, {"search": "کتاب", "language": "en", "page_size": 1})
        self.assertEqual(response.data["count"], 1)
        self.assertIsNone(response.data["next"])
        self.assertEqual(self.ids(access_policy="confidential"), [])

    def test_calendar_boundaries_exclude_unknown_year_systems(self):
        self.assertEqual(self.ids(year_from="۱۴۰۲", year_to=1402, calendar_type="jalali"), [self.first.pk])
        self.assertEqual(self.ids(year_to=2023, calendar_type="gregorian"), [self.second.pk])
        self.assertEqual(self.ids(year_from=1400, calendar_type="jalali"), [self.first.pk, self.third.pk])

    def test_publication_sort_uses_start_of_year_and_unknown_last(self):
        self.assertEqual(self.ids(sort="publication_date")[:4],
                         [self.third.pk, DigitalResource.objects.get(file_type="epub").pk,
                          self.first.pk, self.second.pk])

    def test_relevance_and_stable_pages(self):
        exact = self.book(9, "اثر", self.other, "en", None, None)
        self.assertEqual(self.ids(sort="relevance", search="اثر")[0], exact.pk)
        for sort in ["title", "publication_date", "created_at", "relevance"]:
            with self.subTest(sort=sort):
                pages = [self.ids(page=p, page_size=2, sort=sort) for p in (1, 2, 3)]
                flat = sum(pages, [])
                self.assertEqual(flat, self.ids(sort=sort))
                self.assertEqual(len(set(flat)), 6)

    def test_bad_parameters(self):
        for params in [
            {"year_from": 1403, "year_to": 1402, "calendar_type": "jalali"},
            {"year_from": 1400}, {"calendar_type": "wrong"}, {"sort": ["title", "relevance"]},
            {"category": 0}, {"file_type": "zip"}, {"page": 0}, {"page": "xyz"},
            {"page_size": -1}, {"access_policy": "other"},
        ]:
            with self.subTest(params=params):
                response = self.client.get(self.url, params)
                self.assertEqual(response.status_code, 400)
                self.assertIn("errors", response.data)

    def test_missing_page(self):
        self.assertEqual(self.client.get(self.url, {"page": 99}).status_code, 404)
