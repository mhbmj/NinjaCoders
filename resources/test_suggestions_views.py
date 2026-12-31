
from django.contrib.auth import get_user_model
from django.urls import reverse

from rest_framework.test import APITestCase

from resources.models import (
    Author,
    Category,
    DigitalResource,
    Publisher,
)


User = get_user_model()


class SearchSuggestionsAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            username="suggestions_api_admin",
            email="suggestions_api_admin@example.com",
            password="test-password",
            role=User.Role.ADMIN,
        )

        cls.reader = User.objects.create_user(
            username="suggestions_api_reader",
            email="suggestions_api_reader@example.com",
            password="test-password",
        )

        cls.category = Category.objects.create(
            name="Programming",
            slug="suggestions-api-programming",
        )

        cls.publisher = Publisher.objects.create(
            name="Suggestions API Publisher",
        )

        cls.public_author = Author.objects.create(
            name="Python Public Author",
            is_author=True,
        )

        cls.public_resource = DigitalResource.objects.create(
            title="Learning Python",
            category=cls.category,
            publisher=cls.publisher,
            language="en",
            description="Public Python programming guide",
            summary="Learn Python programming",
            keywords=["Python", "Programming"],
            status=DigitalResource.Status.PUBLISHED,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=cls.admin,
        )

        cls.public_resource.authors.add(cls.public_author)

        cls.private_author = Author.objects.create(
            name="Secret Python Author",
            is_author=True,
        )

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

        cls.private_resource.authors.add(cls.private_author)

    def setUp(self):
        self.url = reverse("resource-search-suggestions")

    def test_public_resource_suggestions_are_returned(self):
        response = self.client.get(
            self.url,
            {"q": "python"},
        )

        self.assertEqual(response.status_code, 200)

        self.assertTrue(
            any(
                item["text"] == "Learning Python"
                and item["type"] == "title"
                for item in response.data["suggestions"]
            )
        )

    def test_confidential_resource_suggestions_are_hidden(self):
        response = self.client.get(
            self.url,
            {"q": "secret"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["suggestions"], [])
        self.assertIsNone(response.data["correction"])

    def test_anonymous_user_can_receive_public_suggestions(self):
        response = self.client.get(
            self.url,
            {"q": "python"},
        )

        self.assertEqual(response.status_code, 200)

        self.assertTrue(
            any(
                item["text"] == "Learning Python"
                for item in response.data["suggestions"]
            )
        )

    def test_authenticated_reader_can_receive_public_suggestions(self):
        self.client.force_authenticate(user=self.reader)

        response = self.client.get(
            self.url,
            {"q": "python"},
        )

        self.assertEqual(response.status_code, 200)

        self.assertTrue(
            any(
                item["text"] == "Learning Python"
                for item in response.data["suggestions"]
            )
        )

    def test_missing_query_returns_empty_result(self):
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data,
            {
                "suggestions": [],
                "correction": None,
            },
        )

    def test_empty_query_returns_empty_result(self):
        response = self.client.get(
            self.url,
            {"q": ""},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data,
            {
                "suggestions": [],
                "correction": None,
            },
        )

    def test_response_is_not_cached(self):
        response = self.client.get(
            self.url,
            {"q": "python"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(
            "no-store",
            response.headers.get("Cache-Control", ""),
        )

    def test_private_author_is_not_suggested(self):
        response = self.client.get(
            self.url,
            {"q": "secret"},
        )

        self.assertEqual(response.status_code, 200)

        suggested_texts = [
            item["text"]
            for item in response.data["suggestions"]
        ]

        self.assertNotIn(
            "Secret Python Author",
            suggested_texts,
        )
