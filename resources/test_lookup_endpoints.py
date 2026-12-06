
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Category, Author, Publisher


class LookupEndpointTests(APITestCase):

    def setUp(self):
        self.category = Category.objects.create(
            name="کتاب‌های علمی",
            slug="scientific-books",
        )

        self.author = Author.objects.create(
            name="نویسنده آزمایشی",
        )

        self.publisher = Publisher.objects.create(
            name="ناشر آزمایشی",
        )

    def test_categories_endpoint_returns_id_title_and_name(self):
        response = self.client.get(reverse("category-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

        category_data = response.data[0]

        self.assertEqual(category_data["id"], self.category.id)
        self.assertEqual(category_data["title"], self.category.name)
        self.assertEqual(category_data["name"], self.category.name)

    def test_authors_endpoint_returns_id_and_name(self):
        response = self.client.get(reverse("author-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

        author_data = response.data[0]

        self.assertEqual(author_data["id"], self.author.id)
        self.assertEqual(author_data["name"], self.author.name)

    def test_publishers_endpoint_returns_id_and_name(self):
        response = self.client.get(reverse("publisher-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

        publisher_data = response.data[0]

        self.assertEqual(publisher_data["id"], self.publisher.id)
        self.assertEqual(publisher_data["name"], self.publisher.name)

    def test_lookup_endpoints_are_public(self):
        endpoints = [
            reverse("category-list"),
            reverse("author-list"),
            reverse("publisher-list"),
        ]

        for endpoint in endpoints:
            with self.subTest(endpoint=endpoint):
                response = self.client.get(endpoint)
                self.assertEqual(response.status_code, 200)
