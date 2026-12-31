
import time

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from rest_framework.test import APIClient

from resources.models import (
    Category,
    DigitalResource,
    ExtractedContent,
    Publisher,
)


User = get_user_model()


class CatalogPerformanceTests(TestCase):
    """
    Basic catalog search benchmark.

    Test conditions:
    - 200 published public resources.
    - PostgreSQL test database.
    - Search through the catalog API.
    - One warm-up request.
    - Five measured requests.
    - Response time includes API processing and serialization.
    """

    RESOURCE_COUNT = 200
    MEASURED_REQUESTS = 5

    @classmethod
    def setUpTestData(cls):
        cls.creator = User.objects.create_user(
            username="catalog_benchmark",
            email="catalog_benchmark@example.test",
            password="test-password",
            role="LIBRARIAN",
        )

        cls.category = Category.objects.create(
            name="Benchmark",
            slug="benchmark",
        )

        cls.publisher = Publisher.objects.create(
            name="Benchmark Publisher",
        )

        resources = []

        for number in range(cls.RESOURCE_COUNT):
            resources.append(
                DigitalResource(
                    title=f"Benchmark Python Resource {number}",
                    language="en",
                    category=cls.category,
                    publisher=cls.publisher,
                    created_by=cls.creator,
                    file_type="pdf",
                    description="Performance benchmark resource",
                    summary="Python search benchmark",
                    keywords=["Python", "Benchmark"],
                    file_path=f"resources/benchmark_{number}.pdf",
                    file_hash=f"{number + 1000:064x}",
                    file_size=20,
                    status=DigitalResource.Status.PUBLISHED,
                    access_policy=DigitalResource.AccessPolicy.PUBLIC,
                    isbn=f"9780000000{number:03d}",
                )
            )

        DigitalResource.objects.bulk_create(resources)

    def setUp(self):
        self.client = APIClient()
        self.url = reverse("resource-list-create")

    def test_catalog_search_response_time(self):
        self.measure_search("benchmark")

    def test_content_only_response_time(self):
        reader = User.objects.create_user(username="benchmark_reader", email="reader@example.test")
        self.client.force_authenticate(user=reader)
        text = ("این یک فصل آزمایشی برای سنجش سرعت جستجوی فارسی است. " * 80) + "عبارت یکتای متن"
        ExtractedContent.objects.bulk_create([
            ExtractedContent(
                resource=book, file_hash=book.file_hash, status=ExtractedContent.Status.READY,
                content=text, indexed_at=timezone.now(),
            )
            for book in DigitalResource.objects.all()
        ])
        self.measure_search("عبارت یکتای متن")

    def measure_search(self, term):
        params = {
            "search": term,
            "page": 1,
            "page_size": 20,
        }

        # Warm-up request.
        warmup_response = self.client.get(self.url, params)

        self.assertEqual(
            warmup_response.status_code,
            200,
            warmup_response.data,
        )

        self.assertEqual(
            warmup_response.data["count"],
            self.RESOURCE_COUNT,
        )

        response_times = []

        for _ in range(self.MEASURED_REQUESTS):
            start = time.perf_counter()

            response = self.client.get(self.url, params)

            elapsed = time.perf_counter() - start

            self.assertEqual(
                response.status_code,
                200,
                response.data,
            )

            self.assertEqual(response.data["count"], self.RESOURCE_COUNT)
            response_times.append(elapsed)

        average_time = sum(response_times) / len(response_times)
        minimum_time = min(response_times)
        maximum_time = max(response_times)

        print(f"\nCatalog Search Performance Benchmark ({term})")
        print("------------------------------------")
        print(f"Resources: {self.RESOURCE_COUNT}")
        print(f"Measured requests: {self.MEASURED_REQUESTS}")
        print(f"Average response: {average_time * 1000:.2f} ms")
        print(f"Minimum response: {minimum_time * 1000:.2f} ms")
        print(f"Maximum response: {maximum_time * 1000:.2f} ms")
