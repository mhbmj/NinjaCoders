from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from access.models import CustomPermission
from resources.models import Author, DigitalResource
from .models import Favorite
from .tests import create_user


class FavoriteTests(APITestCase):
    def setUp(self):
        self.member = create_user("sara")
        self.other = create_user("mina")
        self.book = self.create_book("کیمیاگر")
        self.list_url = reverse("auth-favorites")
        self.url = reverse("auth-favorite", args=[self.book.pk])
        self.detail = reverse("resource-detail", args=[self.book.pk])
        self.catalog = reverse("resource-list-create")
        self.sign_in(self.member)

    def create_book(self, title):
        return DigitalResource.objects.create(created_by=self.other, status="published", access_policy="members",
                                              title=title, file_type="pdf", file_path="private/book.pdf")

    def sign_in(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")

    def test_only_active_authenticated_accounts_can_save(self):
        self.client.credentials()
        for request, url in ((self.client.get, self.list_url), (self.client.put, self.url), (self.client.delete, self.url)):
            self.assertEqual(request(url).status_code, 401)
        self.member.account_status = "blocked"
        self.member.save()
        self.sign_in(self.member)
        self.assertEqual(self.client.put(self.url).status_code, 403)
        self.assertFalse(Favorite.objects.exists())

    def test_repeated_put_delete_and_private_catalog_flags(self):
        for _ in range(2):
            self.assertEqual(self.client.put(self.url, {"user": self.other.pk}).status_code, 200)
        self.assertEqual(Favorite.objects.count(), 1)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Favorite.objects.create(resource=self.book, user=self.member)
        response = self.client.get(self.catalog)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertTrue(response.data["results"][0]["is_favorite"])
        detail = self.client.get(self.detail).data
        self.assertTrue(detail["is_favorite"])
        self.assertFalse(detail["access"]["online_read"]["allowed"])
        self.assertFalse(detail["access"]["download"]["allowed"])
        self.assertEqual(self.client.get(reverse("auth-library-summary")).data["counts"]["all"], 0)
        self.sign_in(self.other)
        self.assertFalse(self.client.get(self.detail).data["is_favorite"])
        self.assertFalse(self.client.get(self.catalog).data["results"][0]["is_favorite"])
        self.assertEqual(self.client.get(self.list_url, {"user": self.member.pk}).data["count"], 0)
        self.assertEqual(self.client.delete(self.url).status_code, 204)
        self.sign_in(self.member)
        self.assertEqual(self.client.get(self.list_url).data["count"], 1)
        for _ in range(2):
            self.assertEqual(self.client.delete(self.url).status_code, 204)
        self.assertFalse(self.client.get(self.detail).data["is_favorite"])

    def test_confidential_book_is_hidden_immediately_on_revocation(self):
        self.book.access_policy = "confidential"
        self.book.save()
        self.assertEqual(self.client.put(self.url).status_code, 404)
        grant = CustomPermission.objects.create(user=self.member, resource=self.book, permission_type="view_metadata")
        self.assertEqual(self.client.put(self.url).status_code, 200)
        self.assertEqual(self.client.get(self.list_url).data["count"], 1)
        grant.revoked_at = timezone.now()
        grant.save()
        response = self.client.get(self.list_url, {"search": self.book.title})
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.data["count"], 0)
        self.assertNotContains(response, self.book.title)
        self.assertEqual(self.client.delete(self.url).status_code, 204)
        self.assertFalse(Favorite.objects.exists())

    def test_managers_cannot_save_drafts_or_archived_books(self):
        self.member.role = "LIBRARIAN"
        self.member.save()
        self.assertEqual(self.client.put(self.url).status_code, 200)
        for status in ("archived", "draft"):
            self.book.status = status
            self.book.save()
            self.assertEqual(self.client.get(self.list_url).data["results"], [])
            self.assertEqual(self.client.put(self.url).status_code, 404)

    def test_search_pagination_and_newest_first(self):
        self.book.authors.add(Author.objects.create(name="کوئلیو"))
        Favorite.objects.create(resource=self.book, user=self.member)
        for i in range(9):
            Favorite.objects.create(resource=self.create_book(str(i)), user=self.member)
        items = self.client.get(self.list_url).data
        self.assertEqual((items["count"], items["pages"], items["results"][0]["title"]), (10, 2, "8"))
        self.assertEqual(self.client.get(self.list_url, {"page": 2}).data["results"][0]["id"], self.book.pk)
        for term in ("كيمياگر", "کوئلیو"):
            match = self.client.get(self.list_url, {"search": term}).data
            self.assertEqual(match["count"], 1)
            self.assertTrue(match["results"][0]["is_favorite"])
            self.assertNotIn("file_path", match["results"][0])
        self.assertEqual(self.client.get(self.list_url, {"page": 0}).status_code, 400)
