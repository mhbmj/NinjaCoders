
from django.contrib.auth import get_user_model
from django.urls import reverse

from rest_framework.test import APITestCase

from .models import DigitalResource, Category, Publisher


User = get_user_model()


class ResourceAccessControlTests(APITestCase):

    def setUp(self):
        self.member = User.objects.create_user(
            username="access_test_member",
            email="access_member@example.com",
            password="test-password-123",
            role=User.Role.MEMBER,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.researcher = User.objects.create_user(
            username="access_test_researcher",
            email="access_researcher@example.com",
            password="test-password-123",
            role=User.Role.RESEARCHER,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.librarian = User.objects.create_user(
            username="access_test_librarian",
            email="access_librarian@example.com",
            password="test-password-123",
            role=User.Role.LIBRARIAN,
            account_status=User.AccountStatus.ACTIVE,
        )

        self.category = Category.objects.create(
            name="Access Test Category",
            slug="access-test-category",
        )

        self.publisher = Publisher.objects.create(
            name="Access Test Publisher",
        )

        self.public_resource = self.create_resource(
            title="Public Resource",
            file_hash="a" * 64,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
        )

        self.members_resource = self.create_resource(
            title="Members Resource",
            file_hash="b" * 64,
            access_policy=DigitalResource.AccessPolicy.MEMBERS,
        )

        self.confidential_resource = self.create_resource(
            title="Confidential Resource",
            file_hash="c" * 64,
            access_policy=DigitalResource.AccessPolicy.CONFIDENTIAL,
        )

        self.list_url = reverse("resource-list-create")

    def create_resource(self, title, file_hash, access_policy):
        return DigitalResource.objects.create(
            title=title,
            publisher=self.publisher,
            category=self.category,
            publication_year=2025,
            language="en",
            file_path=f"resources/{title.replace(' ', '_')}.pdf",
            file_type=DigitalResource.FileType.PDF,
            file_size=100,
            file_hash=file_hash,
            status=DigitalResource.Status.PUBLISHED,
            access_policy=access_policy,
            created_by=self.librarian,
        )

    def get_resource_detail_url(self, resource):
        return reverse(
            "resource-detail",
            kwargs={"pk": resource.id},
        )

    def get_returned_ids(self, response):
        return [
            item["id"] for item in response.data["results"]
        ]

    def test_guest_sees_only_public_resources_in_list(self):
        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)

        returned_ids = self.get_returned_ids(response)

        self.assertIn(self.public_resource.id, returned_ids)
        self.assertNotIn(self.members_resource.id, returned_ids)
        self.assertNotIn(self.confidential_resource.id, returned_ids)

    def test_active_member_sees_public_and_members_resources_in_list(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)

        returned_ids = self.get_returned_ids(response)

        self.assertIn(self.public_resource.id, returned_ids)
        self.assertIn(self.members_resource.id, returned_ids)
        self.assertNotIn(self.confidential_resource.id, returned_ids)

    def test_active_researcher_sees_public_and_members_resources_in_list(self):
        self.client.force_authenticate(user=self.researcher)

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)

        returned_ids = self.get_returned_ids(response)

        self.assertIn(self.public_resource.id, returned_ids)
        self.assertIn(self.members_resource.id, returned_ids)
        self.assertNotIn(self.confidential_resource.id, returned_ids)

    def test_guest_can_view_public_resource_detail(self):
        url = self.get_resource_detail_url(self.public_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)

    def test_guest_cannot_view_members_resource_detail(self):
        url = self.get_resource_detail_url(self.members_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 404)

    def test_guest_cannot_view_confidential_resource_detail(self):
        url = self.get_resource_detail_url(self.confidential_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 404)

    def test_active_member_can_view_members_resource_detail(self):
        self.client.force_authenticate(user=self.member)

        url = self.get_resource_detail_url(self.members_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)

    def test_active_member_can_view_public_resource_detail(self):
        self.client.force_authenticate(user=self.member)

        url = self.get_resource_detail_url(self.public_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)

    def test_member_cannot_view_confidential_resource_without_permission(self):
        self.client.force_authenticate(user=self.member)

        url = self.get_resource_detail_url(self.confidential_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 404)

    def test_active_researcher_can_view_members_resource_detail(self):
        self.client.force_authenticate(user=self.researcher)

        url = self.get_resource_detail_url(self.members_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)

    def test_researcher_cannot_view_confidential_resource_without_permission(self):
        self.client.force_authenticate(user=self.researcher)

        url = self.get_resource_detail_url(self.confidential_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 404)

    def test_resource_metadata_does_not_expose_file_path(self):
        url = self.get_resource_detail_url(self.public_resource)

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("file_path", response.data)

    # Search tests

    def test_guest_search_returns_only_matching_public_resources(self):
        response = self.client.get(
            self.list_url,
            {"search": "Resource"},
        )

        self.assertEqual(response.status_code, 200)

        returned_ids = self.get_returned_ids(response)

        self.assertEqual(response.data["count"], 1)
        self.assertEqual(returned_ids, [self.public_resource.id])

    def test_active_member_search_returns_public_and_members_resources(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(
            self.list_url,
            {"search": "Resource"},
        )

        self.assertEqual(response.status_code, 200)

        returned_ids = self.get_returned_ids(response)

        self.assertEqual(response.data["count"], 2)
        self.assertIn(self.public_resource.id, returned_ids)
        self.assertIn(self.members_resource.id, returned_ids)
        self.assertNotIn(self.confidential_resource.id, returned_ids)

    def test_guest_search_does_not_reveal_confidential_resources(self):
        response = self.client.get(
            self.list_url,
            {"search": "Confidential"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])

    def test_member_search_does_not_reveal_confidential_resources(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(
            self.list_url,
            {"search": "Confidential"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])

    def test_search_is_case_insensitive_and_ignores_surrounding_whitespace(self):
        response = self.client.get(
            self.list_url,
            {"search": "  pUbLiC rEsOuRcE  "},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            self.get_returned_ids(response),
            [self.public_resource.id],
        )

    def test_search_count_is_calculated_before_pagination(self):
        second_public_resource = self.create_resource(
            title="Public Resource Second",
            file_hash="d" * 64,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
        )

        response = self.client.get(
            self.list_url,
            {
                "search": "Public Resource",
                "page_size": 1,
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(len(response.data["results"]), 1)

        returned_ids = self.get_returned_ids(response)

        self.assertIn(
            returned_ids[0],
            [
                self.public_resource.id,
                second_public_resource.id,
            ],
        )
