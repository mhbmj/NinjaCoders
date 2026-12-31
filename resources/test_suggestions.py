
from django.contrib.auth import get_user_model
from django.test import TestCase

from access.services import VIEW_METADATA, accessible_resources
from resources.models import (
    Author,
    Category,
    DigitalResource,
    Publisher,
)
from resources.suggestions import (
    correction_threshold,
    get_search_suggestions,
    levenshtein_distance,
)


User = get_user_model()


class LevenshteinDistanceTests(TestCase):
    def test_identical_strings_have_zero_distance(self):
        self.assertEqual(
            levenshtein_distance("python", "python"),
            0,
        )

    def test_single_character_substitution(self):
        self.assertEqual(
            levenshtein_distance("python", "pythun"),
            1,
        )

    def test_single_character_insertion(self):
        self.assertEqual(
            levenshtein_distance("python", "pythonn"),
            1,
        )

    def test_single_character_deletion(self):
        self.assertEqual(
            levenshtein_distance("python", "pyton"),
            1,
        )

    def test_empty_string(self):
        self.assertEqual(
            levenshtein_distance("", "python"),
            6,
        )

    def test_both_empty_strings(self):
        self.assertEqual(
            levenshtein_distance("", ""),
            0,
        )

    def test_distance_is_symmetric(self):
        self.assertEqual(
            levenshtein_distance("kitten", "sitting"),
            levenshtein_distance("sitting", "kitten"),
        )

    def test_correction_threshold(self):
        self.assertEqual(correction_threshold("abc"), 0)
        self.assertEqual(correction_threshold("python"), 1)
        self.assertEqual(correction_threshold("programming"), 2)


class SearchSuggestionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            username="suggestion_admin",
            email="suggestion_admin@example.com",
            password="test-password",
            role=User.Role.ADMIN,
        )

        cls.reader = User.objects.create_user(
            username="suggestion_reader",
            email="suggestion_reader@example.com",
            password="test-password",
        )

        cls.category = Category.objects.create(
            name="Programming",
            slug="programming",
        )

        cls.publisher = Publisher.objects.create(
            name="Test Publisher",
        )

        cls.author = Author.objects.create(
            name="Python Expert",
            is_author=True,
        )

        cls.visible_resource = DigitalResource.objects.create(
            title="Learning Python",
            category=cls.category,
            publisher=cls.publisher,
            language="en",
            description="Python programming guide",
            summary="Learn Python programming",
            keywords=["Python", "Programming"],
            status=DigitalResource.Status.PUBLISHED,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=cls.admin,
        )

        cls.visible_resource.authors.add(cls.author)

        cls.private_resource = DigitalResource.objects.create(
            title="Secret Python Manual",
            category=cls.category,
            publisher=cls.publisher,
            language="en",
            description="Private resource",
            summary="Private information",
            keywords=["SecretKeyword"],
            status=DigitalResource.Status.PUBLISHED,
            access_policy=DigitalResource.AccessPolicy.CONFIDENTIAL,
            created_by=cls.admin,
        )

        cls.private_author = Author.objects.create(
            name="Secret Python Author",
            is_author=True,
        )

        cls.private_resource.authors.add(cls.private_author)

    def get_visible_queryset(self):
        return accessible_resources(
            self.reader,
            DigitalResource.objects.all(),
            VIEW_METADATA,
        )

    def test_title_suggestion(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "python",
        )

        self.assertTrue(
            any(
                item["text"] == "Learning Python"
                and item["type"] == "title"
                for item in result["suggestions"]
            )
        )

    def test_author_suggestion(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "python",
        )

        self.assertTrue(
            any(
                item["text"] == "Python Expert"
                and item["type"] == "author"
                for item in result["suggestions"]
            )
        )

    def test_keyword_suggestion(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "python",
        )

        self.assertTrue(
            any(
                item["text"] == "Python"
                and item["type"] == "keyword"
                for item in result["suggestions"]
            )
        )

    def test_private_resource_is_not_suggested(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "secret",
        )

        self.assertEqual(result["suggestions"], [])
        self.assertIsNone(result["correction"])

    def test_typo_correction_is_returned(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "pythun",
        )

        self.assertIsNotNone(result["correction"])
        self.assertEqual(
            result["correction"]["original"],
            "pythun",
        )

    def test_original_query_is_not_changed(self):
        query = "pythun"

        result = get_search_suggestions(
            self.get_visible_queryset(),
            query,
        )

        self.assertEqual(query, "pythun")
        self.assertEqual(
            result["correction"]["original"],
            query,
        )

    def test_short_query_does_not_get_correction(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "py",
        )

        self.assertIsNone(result["correction"])

    def test_empty_query_returns_empty_result(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "",
        )

        self.assertEqual(
            result,
            {
                "suggestions": [],
                "correction": None,
            },
        )

    def test_suggestion_limit_is_respected(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "python",
            limit=1,
        )

        self.assertLessEqual(
            len(result["suggestions"]),
            1,
        )

    def test_invalid_limit_uses_default(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            "python",
            limit="invalid",
        )

        self.assertLessEqual(
            len(result["suggestions"]),
            10,
        )

    def test_persian_normalization_is_applied(self):
        self.visible_resource.keywords = ["کتاب فارسی"]
        self.visible_resource.save(update_fields=["keywords"])

        result = get_search_suggestions(
            self.get_visible_queryset(),
            "كتاب",
        )

        self.assertTrue(
            any(
                item["text"] == "کتاب فارسی"
                for item in result["suggestions"]
            )
        )

    def test_non_string_query_returns_empty_result(self):
        result = get_search_suggestions(
            self.get_visible_queryset(),
            None,
        )

        self.assertEqual(
            result,
            {
                "suggestions": [],
                "correction": None,
            },
        )
