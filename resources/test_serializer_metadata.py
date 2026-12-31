
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Category, DigitalResource, Publisher


User = get_user_model()


class ResourceMetadataSerializerTests(APITestCase):

    def setUp(self):
        self.librarian = User.objects.create_user(
            username="metadata_librarian",
            email="metadata_librarian@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.category = Category.objects.create(
            name="Metadata Test Category",
            slug="metadata-test-category",
        )

        self.publisher = Publisher.objects.create(
            name="Metadata Test Publisher",
        )

        self.client.force_authenticate(user=self.librarian)

        self.list_url = reverse("resource-list-create")

    def create_resource(self, **extra_data):
        data = {
            "title": "Metadata Test Book",
            "publisher": self.publisher.pk,
            "category": self.category.pk,
            "language": "fa",
            "access_policy": "public",
            "status": "draft",
        }

        data.update(extra_data)

        response = self.client.post(
            self.list_url,
            data,
            format="json",
        )

        self.assertEqual(
            response.status_code,
            201,
            response.data,
        )

        return DigitalResource.objects.get(
            pk=response.data["id"],
        ), response

    def get_detail_url(self, resource):
        return reverse(
            "resource-detail",
            kwargs={"pk": resource.pk},
        )

    def test_create_resource_with_summary_and_keywords(self):
        resource, response = self.create_resource(
            summary="خلاصه‌ای از محتوای کتاب",
            keywords=[
                "برنامه نویسی",
                "آموزش پایتون",
            ],
        )

        self.assertEqual(
            resource.summary,
            "خلاصه‌ای از محتوای کتاب",
        )

        self.assertEqual(
            resource.keywords,
            [
                "برنامه نویسی",
                "آموزش پایتون",
            ],
        )

        self.assertEqual(
            response.data["summary"],
            "خلاصه‌ای از محتوای کتاب",
        )

        self.assertEqual(
            response.data["keywords"],
            [
                "برنامه نویسی",
                "آموزش پایتون",
            ],
        )

    def test_summary_and_keywords_are_optional(self):
        resource, response = self.create_resource()

        self.assertEqual(resource.summary, "")
        self.assertEqual(resource.keywords, [])

        self.assertEqual(response.data["summary"], "")
        self.assertEqual(response.data["keywords"], [])

    def test_keywords_remove_empty_and_duplicate_values(self):
        resource, response = self.create_resource(
            keywords=[
                "  برنامه نویسی  ",
                "",
                "آموزش پایتون",
                "برنامه نویسی",
                "   ",
                "آموزش پایتون ",
                " Django ",
            ],
        )

        expected_keywords = [
            "برنامه نویسی",
            "آموزش پایتون",
            "Django",
        ]

        self.assertEqual(
            resource.keywords,
            expected_keywords,
        )

        self.assertEqual(
            response.data["keywords"],
            expected_keywords,
        )

    def test_keywords_duplicate_check_is_case_insensitive(self):
        resource, response = self.create_resource(
            keywords=[
                "Python",
                "python",
                "PYTHON",
            ],
        )

        self.assertEqual(
            resource.keywords,
            ["Python"],
        )

        self.assertEqual(
            response.data["keywords"],
            ["Python"],
        )

    def test_keywords_accept_json_array_in_multipart_request(self):
        response = self.client.post(
            self.list_url,
            {
                "title": "Multipart Metadata Book",
                "publisher": str(self.publisher.pk),
                "category": str(self.category.pk),
                "language": "fa",
                "access_policy": "public",
                "status": "draft",
                "summary": "خلاصه کتاب",
                "keywords": (
                    '["برنامه نویسی", "پایتون", "برنامه نویسی"]'
                ),
            },
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            201,
            response.data,
        )

        resource = DigitalResource.objects.get(
            pk=response.data["id"],
        )

        self.assertEqual(
            resource.summary,
            "خلاصه کتاب",
        )

        self.assertEqual(
            resource.keywords,
            [
                "برنامه نویسی",
                "پایتون",
            ],
        )

    def test_keywords_reject_invalid_json_string(self):
        response = self.client.post(
            self.list_url,
            {
                "title": "Invalid Keywords Book",
                "publisher": self.publisher.pk,
                "category": self.category.pk,
                "language": "fa",
                "access_policy": "public",
                "status": "draft",
                "keywords": '["Python", ',
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("keywords", response.data["errors"])

    def test_keywords_reject_non_list_json_value(self):
        response = self.client.post(
            self.list_url,
            {
                "title": "Invalid Keywords Book",
                "publisher": self.publisher.pk,
                "category": self.category.pk,
                "language": "fa",
                "access_policy": "public",
                "status": "draft",
                "keywords": "Python",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("keywords", response.data["errors"])

    def test_keywords_reject_non_string_items(self):
        response = self.client.post(
            self.list_url,
            {
                "title": "Invalid Keywords Book",
                "publisher": self.publisher.pk,
                "category": self.category.pk,
                "language": "fa",
                "access_policy": "public",
                "status": "draft",
                "keywords": [
                    "Python",
                    123,
                    "Django",
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("keywords", response.data["errors"])

    def test_patch_preserves_omitted_metadata_fields(self):
        resource, _ = self.create_resource(
            summary="خلاصه اولیه",
            keywords=[
                "پایتون",
                "جنگو",
            ],
        )

        response = self.client.patch(
            self.get_detail_url(resource),
            {
                "version": resource.version,
                "title": "Updated Metadata Book",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        resource.refresh_from_db()

        self.assertEqual(
            resource.summary,
            "خلاصه اولیه",
        )

        self.assertEqual(
            resource.keywords,
            [
                "پایتون",
                "جنگو",
            ],
        )

    def test_patch_can_clear_summary_and_keywords(self):
        resource, _ = self.create_resource(
            summary="خلاصه‌ای که باید پاک شود",
            keywords=[
                "پایتون",
                "جنگو",
            ],
        )

        response = self.client.patch(
            self.get_detail_url(resource),
            {
                "version": resource.version,
                "summary": "",
                "keywords": [],
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        resource.refresh_from_db()

        self.assertEqual(resource.summary, "")
        self.assertEqual(resource.keywords, [])

        self.assertEqual(response.data["summary"], "")
        self.assertEqual(response.data["keywords"], [])

    def test_patch_can_update_only_summary(self):
        resource, _ = self.create_resource(
            summary="خلاصه اولیه",
            keywords=["پایتون", "جنگو"],
        )

        response = self.client.patch(
            self.get_detail_url(resource),
            {
                "version": resource.version,
                "summary": "خلاصه جدید",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        resource.refresh_from_db()

        self.assertEqual(resource.summary, "خلاصه جدید")
        self.assertEqual(
            resource.keywords,
            ["پایتون", "جنگو"],
        )

    def test_patch_can_update_only_keywords(self):
        resource, _ = self.create_resource(
            summary="خلاصه اولیه",
            keywords=["پایتون"],
        )

        response = self.client.patch(
            self.get_detail_url(resource),
            {
                "version": resource.version,
                "keywords": [
                    "جنگو",
                    "برنامه نویسی",
                ],
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        resource.refresh_from_db()

        self.assertEqual(
            resource.summary,
            "خلاصه اولیه",
        )

        self.assertEqual(
            resource.keywords,
            [
                "جنگو",
                "برنامه نویسی",
            ],
        )
