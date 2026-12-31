
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from access.models import CustomPermission

from .models import (
    Author,
    Category,
    DigitalResource,
    ExtractedContent,
    Publisher,
)


class CatalogTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.url = reverse("resource-list-create")
        cls.creator = get_user_model().objects.create_user(
            username="catalog",
            role="LIBRARIAN",
        )
        cls.reader = get_user_model().objects.create_user(
            username="catalog_reader",
            email="catalog_reader@example.test",
        )

        cls.parent = Category.objects.create(
            name="ادبیات",
            slug="literature",
        )
        cls.child = Category.objects.create(
            name="داستان",
            slug="story",
            parent=cls.parent,
        )
        cls.leaf = Category.objects.create(
            name="رمان",
            slug="novel",
            parent=cls.child,
        )
        cls.other = Category.objects.create(
            name="علمی",
            slug="science",
        )
        cls.publisher = Publisher.objects.create(name="نشر کیان")

        cls.first = cls.book(
            1, "كتاب‌های کوچک", cls.leaf, "en", 1402, "jalali"
        )
        cls.first.authors.add(
            Author.objects.create(name="مينا"),
            Author.objects.create(name="مینا احمدی"),
        )

        cls.second = cls.book(
            2, "اثر عربی", cls.child, "ar", 2023, "gregorian"
        )
        cls.third = cls.book(
            3, "اثر فارسی", cls.parent, "fa", 1403, "jalali"
        )
        cls.fourth = cls.book(
            4,
            "اثر دیگر",
            cls.child,
            "ar",
            2024,
            "gregorian",
            file_type="epub",
        )
        cls.fifth = cls.book(
            5, "اثر دیگر", cls.other, "en", 1401, None
        )
        cls.confidential = cls.book(
            6,
            "کتاب",
            cls.leaf,
            "en",
            1402,
            "jalali",
            access_policy="confidential",
        )
        cls.archived = cls.book(
            7,
            "کتاب",
            cls.leaf,
            "en",
            1402,
            "jalali",
            status="archived",
        )
        cls.draft = cls.book(
            8,
            "کتاب",
            cls.leaf,
            "en",
            1402,
            "jalali",
            status="draft",
        )

        cls.secret_phrase = "عبارت محرمانه آزمایشی"

        ExtractedContent.objects.create(
            resource=cls.confidential,
            file_hash=cls.confidential.file_hash,
            status=ExtractedContent.Status.READY,
            content=cls.secret_phrase,
            indexed_at=timezone.now(),
        )

    @classmethod
    def book(cls, n, title, category, language, year, calendar, **overrides):
        fields = dict(
            title=title,
            language=language,
            category=category,
            publication_year=year,
            calendar_type=calendar,
            created_by=cls.creator,
            file_type="pdf",
            description="عبارت نایاب",
            publisher=cls.publisher if n == 1 else None,
            file_path=f"resources/{n}.pdf",
            file_hash=f"{n:064x}",
            file_size=20,
            status="published",
            access_policy="public",
            isbn=f"978000000000{n}",
        )

        return DigitalResource.objects.create(**{**fields, **overrides})

    def grant_permission(self, permission_type):
        return CustomPermission.objects.create(
            user=self.reader,
            resource=self.confidential,
            permission_type=permission_type,
            granted_by=self.creator,
        )

    def ids(self, **params):
        response = self.client.get(self.url, params)
        self.assertEqual(response.status_code, 200, response.data)

        return [row["id"] for row in response.data["results"]]

    def test_persian_equivalents_and_spaces(self):
        for term in [
            "کتاب های کوچک",
            "  كتاب  هاي کوچک  ",
            "کتابهای کوچک",
            "کتاب‌های کوچک",
        ]:
            with self.subTest(term=term):
                self.assertEqual(self.ids(search=term), [self.first.pk])

    def test_contributors_publisher_and_isbn(self):
        for term in [
            "مینا",
            "مينا",
            "نشر كيان",
            self.first.isbn,
        ]:
            with self.subTest(term=term):
                self.assertEqual(self.ids(search=term), [self.first.pk])

    def test_translator_is_searchable_without_author_match(self):
        translator = Author.objects.create(
            name="مترجم مستقل",
            is_author=False,
            is_translator=True,
        )

        resource = self.book(
            12,
            "کتاب با مترجم مستقل",
            self.other,
            "fa",
            None,
            None,
        )
        resource.translators.add(translator)

        self.assertEqual(
            self.ids(search="مترجم مستقل"),
            [resource.pk],
        )

    def test_description_is_searchable_but_category_is_not(self):
        expected_ids = [
            self.first.pk,
            self.second.pk,
            self.third.pk,
            self.fourth.pk,
            self.fifth.pk,
        ]

        self.assertEqual(
            self.ids(search="عبارت نایاب"),
            expected_ids,
        )

        self.assertEqual(
            self.ids(search="رمان"),
            [],
        )

    def test_summary_is_searchable(self):
        resource = self.second
        resource.summary = "مفهوم یکتای خلاصه کتاب"
        resource.save(update_fields=["summary"])

        self.assertEqual(
            self.ids(search="مفهوم یکتا"),
            [resource.pk],
        )

    def test_keywords_are_searchable(self):
        resource = self.third
        resource.keywords = [
            "برنامه نویسی پایتون",
            "آموزش Django",
        ]
        resource.save(update_fields=["keywords"])

        self.assertEqual(
            self.ids(search="برنامه نویسی"),
            [resource.pk],
        )

        self.assertEqual(
            self.ids(search="django"),
            [resource.pk],
        )

    def test_summary_and_keywords_support_persian_normalization(self):
        resource = self.second
        resource.summary = "آموزش كتاب های پیشرفته"
        resource.keywords = ["برنامه‌نویسی پایتون"]
        resource.save(update_fields=["summary", "keywords"])

        self.assertEqual(
            self.ids(search="کتابهای پیشرفته"),
            [resource.pk],
        )

        self.assertEqual(
            self.ids(search="برنامه نویسی"),
            [resource.pk],
        )

    def test_title_has_higher_relevance_than_summary_and_keywords(self):
        title_match = self.book(
            9,
            "برنامه نویسی پیشرفته",
            self.other,
            "en",
            None,
            None,
        )

        summary_match = self.book(
            10,
            "کتاب خلاصه",
            self.other,
            "en",
            None,
            None,
            summary="برنامه نویسی برای مبتدیان",
        )

        keyword_match = self.book(
            11,
            "کتاب کلیدواژه",
            self.other,
            "en",
            None,
            None,
            keywords=["برنامه نویسی"],
        )

        self.assertEqual(
            self.ids(search="برنامه نویسی"),
            [
                title_match.pk,
                summary_match.pk,
                keyword_match.pk,
            ],
        )

    def test_contributors_rank_above_summary_description_and_extracted_text(self):
        query = "عبارت رتبه بندی"

        author_match = self.book(
            13,
            "کتاب نویسنده",
            self.other,
            "fa",
            None,
            None,
        )
        author_match.authors.add(
            Author.objects.create(
                name=query,
                is_author=True,
                is_translator=False,
            )
        )

        translator_match = self.book(
            14,
            "کتاب مترجم",
            self.other,
            "fa",
            None,
            None,
        )
        translator_match.translators.add(
            Author.objects.create(
                name=query,
                is_author=False,
                is_translator=True,
            )
        )

        summary_match = self.book(
            15,
            "کتاب خلاصه",
            self.other,
            "fa",
            None,
            None,
            summary=query,
        )

        description_match = self.book(
            16,
            "کتاب توضیحات",
            self.other,
            "fa",
            None,
            None,
            description=query,
        )

        extracted_match = self.book(
            17,
            "کتاب متن استخراج شده",
            self.other,
            "fa",
            None,
            None,
        )

        ExtractedContent.objects.create(
            resource=extracted_match,
            file_hash=extracted_match.file_hash,
            status=ExtractedContent.Status.READY,
            content=query,
            indexed_at=timezone.now(),
        )

        # Extracted text search requires ONLINE_READ access.
        self.client.force_authenticate(user=self.reader)

        results = self.ids(search=query)

        contributor_ids = {
            author_match.pk,
            translator_match.pk,
        }

        self.assertEqual(
            set(results[:2]),
            contributor_ids,
        )

        self.assertEqual(
            set(results[2:]),
            {
                summary_match.pk,
                description_match.pk,
                extracted_match.pk,
            },
        )

    def test_metadata_search_does_not_reveal_hidden_resources(self):
        self.confidential.summary = self.secret_phrase
        self.confidential.keywords = [self.secret_phrase]
        self.confidential.save(
            update_fields=["summary", "keywords"]
        )

        self.client.force_authenticate(user=self.reader)

        response = self.client.get(
            self.url,
            {"search": self.secret_phrase},
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])

    def test_or_within_and_across_filters(self):
        self.assertEqual(
            self.ids(
                category=[self.parent.pk, self.child.pk],
                language=["en", "ar", "en"],
                file_type="pdf",
                access_policy=["public", "members"],
            ),
            [self.first.pk, self.second.pk],
        )

    def test_category_includes_all_descendants_even_with_cycles(self):
        self.parent.parent = self.leaf
        self.parent.save()

        self.assertEqual(
            len(self.ids(category=self.parent.pk)),
            4,
        )

    def test_hidden_resources_do_not_affect_counts(self):
        response = self.client.get(
            self.url,
            {
                "search": "کتاب",
                "language": "en",
                "page_size": 1,
            },
        )

        self.assertEqual(response.data["count"], 1)
        self.assertIsNone(response.data["next"])
        self.assertEqual(
            self.ids(access_policy="confidential"),
            [],
        )

    def test_metadata_permission_alone_does_not_reveal_content_match(self):
        self.client.force_authenticate(user=self.reader)

        self.grant_permission(
            CustomPermission.PermissionType.VIEW_METADATA
        )

        visible_ids = self.ids()
        self.assertIn(self.confidential.pk, visible_ids)

        response = self.client.get(
            self.url,
            {
                "search": self.secret_phrase,
                "page_size": 1,
            },
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])
        self.assertIsNone(response.data["next"])

    def test_online_read_without_metadata_does_not_reveal_resource(self):
        self.client.force_authenticate(user=self.reader)

        self.grant_permission(
            CustomPermission.PermissionType.ONLINE_READ
        )

        response = self.client.get(
            self.url,
            {
                "search": self.secret_phrase,
            },
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])

    def test_both_metadata_and_online_read_allow_content_search(self):
        self.client.force_authenticate(user=self.reader)

        self.grant_permission(
            CustomPermission.PermissionType.VIEW_METADATA
        )
        self.grant_permission(
            CustomPermission.PermissionType.ONLINE_READ
        )

        response = self.client.get(
            self.url,
            {
                "search": self.secret_phrase,
                "page_size": 1,
            },
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            [row["id"] for row in response.data["results"]],
            [self.confidential.pk],
        )

    def test_content_visibility_changes_immediately_on_revocation_and_archive(self):
        self.client.force_authenticate(user=self.reader)
        self.grant_permission(CustomPermission.PermissionType.VIEW_METADATA)
        grant = self.grant_permission(CustomPermission.PermissionType.ONLINE_READ)
        self.assertEqual(self.ids(search=self.secret_phrase), [self.confidential.pk])
        grant.revoked_at = timezone.now()
        grant.save(update_fields=["revoked_at"])
        self.assertEqual(self.ids(search=self.secret_phrase), [])
        grant.revoked_at = None
        grant.save(update_fields=["revoked_at"])
        self.confidential.status = DigitalResource.Status.ARCHIVED
        self.confidential.save(update_fields=["status"])
        self.assertEqual(self.ids(search=self.secret_phrase), [])

    def test_calendar_boundaries_exclude_unknown_year_systems(self):
        self.assertEqual(
            self.ids(
                year_from="۱۴۰۲",
                year_to=1402,
                calendar_type="jalali",
            ),
            [self.first.pk],
        )

        self.assertEqual(
            self.ids(
                year_to=2023,
                calendar_type="gregorian",
            ),
            [self.second.pk],
        )

        self.assertEqual(
            self.ids(
                year_from=1400,
                calendar_type="jalali",
            ),
            [self.first.pk, self.third.pk],
        )

    def test_publication_sort_uses_start_of_year_and_unknown_last(self):
        epub_resource = DigitalResource.objects.get(file_type="epub")

        self.assertEqual(
            self.ids(sort="publication_date")[:4],
            [
                self.third.pk,
                epub_resource.pk,
                self.first.pk,
                self.second.pk,
            ],
        )

    def test_relevance_and_stable_pages(self):
        exact = self.book(
            9,
            "اثر",
            self.other,
            "en",
            None,
            None,
        )

        self.assertEqual(
            self.ids(sort="relevance", search="اثر")[0],
            exact.pk,
        )

        for sort in [
            "title",
            "publication_date",
            "created_at",
            "relevance",
        ]:
            with self.subTest(sort=sort):
                pages = [
                    self.ids(page=page, page_size=2, sort=sort)
                    for page in (1, 2, 3)
                ]

                flat = sum(pages, [])

                self.assertEqual(flat, self.ids(sort=sort))
                self.assertEqual(len(set(flat)), 6)

    def test_bad_parameters(self):
        for params in [
            {
                "year_from": 1403,
                "year_to": 1402,
                "calendar_type": "jalali",
            },
            {"year_from": 1400},
            {"calendar_type": "wrong"},
            {"sort": ["title", "relevance"]},
            {"category": 0},
            {"file_type": "zip"},
            {"page": 0},
            {"page": "xyz"},
            {"page_size": -1},
            {"access_policy": "other"},
        ]:
            with self.subTest(params=params):
                response = self.client.get(self.url, params)

                self.assertEqual(response.status_code, 400)
                self.assertIn("errors", response.data)

    def test_missing_page(self):
        self.assertEqual(
            self.client.get(self.url, {"page": 99}).status_code,
            404,
        )
