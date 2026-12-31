import tempfile
from datetime import timedelta

from django.contrib.auth.models import Group
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from access.models import CustomPermission
from resources.models import Author, Collection, DigitalResource
from subscriptions.models import SubscriptionPlan, UserSubscription
from .tests import create_user


class LibrarySummaryTests(APITestCase):
    def setUp(self):
        media = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.owner = create_user("owner", role="LIBRARIAN")
        self.member = create_user("reader")
        self.url = reverse("auth-library-summary")
        self.now = timezone.now()
        self.collection = Collection.objects.create(title="داستان", created_by=self.owner)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.member)}")

    def book(self, title="کتاب", policy="members", status="published"):
        book = DigitalResource.objects.create(created_by=self.owner, title=title, status=status,
                                              access_policy=policy, file_type="pdf")
        book.file_path.save("private.pdf", ContentFile(b"book"))
        return book

    def grant(self, book, operation="online_read", **kwargs):
        return CustomPermission.objects.create(user=self.member, resource=book, permission_type=operation,
                                               start_date=self.now - timedelta(days=2), **kwargs)

    def subscribe(self):
        plan = SubscriptionPlan.objects.create(title="طرح سالانه", duration_days=365, price=25000, download_limit=8)
        plan.collections.add(self.collection)
        return UserSubscription.objects.create(user=self.member, plan=plan, start_date=self.now - timedelta(days=1),
                                              end_date=self.now + timedelta(days=30))

    def test_authentication_and_empty_private_shelf(self):
        self.book(policy="public")
        self.grant(self.book(), "view_metadata")
        response = self.client.get(self.url)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.data["counts"], {"all": 0, "online_read": 0, "download": 0})
        self.assertIsNone(response.data["subscription"])
        self.member.account_status = "blocked"
        self.member.save()
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.credentials()
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_independent_actions_metadata_and_account_isolation(self):
        book = self.book("ناپیدا", "confidential")
        self.grant(book, "download")
        self.grant(self.book("دوم"))
        response = self.client.get(self.url)
        self.assertNotContains(response, book.title)
        self.assertEqual(response.data["counts"], {"all": 1, "online_read": 1, "download": 0})
        self.grant(book, "view_metadata")
        data = self.client.get(self.url, {"access": "download"}).data
        self.assertEqual(data["matched"], 1)
        self.assertFalse(data["results"][0]["online_read"])
        self.assertNotIn("file_path", data["results"][0])
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(self.url, {"user": self.member.pk}).data["results"], [])

    def test_group_collection_and_direct_grant_are_counted_once(self):
        book = self.book(policy="inherit")
        self.collection.resources.add(book)
        group = Group.objects.create(name="students")
        self.member.groups.add(group)
        CustomPermission.objects.create(group=group, collection=self.collection, permission_type="download")
        self.grant(book)
        data = self.client.get(self.url).data
        self.assertEqual(data["counts"], {"all": 1, "online_read": 1, "download": 1})
        grants = data["results"][0]["grants"]
        self.assertCountEqual(
            [(g["source"], g["scope"], g["operations"]) for g in grants],
            [("direct", "resource", ["online_read"]), ("group", "collection", ["download"])],
        )
        self.member.groups.clear()
        row = self.client.get(self.url).data["results"][0]
        self.assertFalse(row["download"])
        self.assertEqual([g["source"] for g in row["grants"]], ["direct"])

    def test_only_current_users_valid_grants_are_described_even_with_overlapping_access(self):
        book = self.book()
        self.collection.resources.add(book)
        sub = self.subscribe()
        direct = self.grant(book, "download", end_date=self.now + timedelta(hours=5))
        self.grant(book, "preview", end_date=self.now)
        self.grant(book, "online_read", revoked_at=self.now)
        CustomPermission.objects.create(user=self.owner, resource=book, permission_type="preview")
        response = self.client.get(self.url)
        data = response.json()
        self.assertIn("server_time", data)
        grants = data["results"][0]["grants"]
        self.assertEqual(len(grants), 2)
        download, plan = grants
        self.assertEqual(download["operations"], ["download"])
        self.assertEqual(download["source"], "direct")
        self.assertEqual(plan["source"], "subscription")
        self.assertEqual(plan["operations"], ["online_read", "download"])
        self.assertEqual(plan["end_date"], data["subscription"]["end_date"])
        self.assertLess(direct.end_date, sub.end_date)
        self.assertNotEqual(download["end_date"], plan["end_date"])
        self.assertEqual(set(download), {"operations", "scope", "source", "start_date", "end_date"})
        direct.revoked_at = timezone.now()
        direct.save()
        self.assertEqual(self.client.get(self.url).json()["results"][0]["grants"], [plan])

    def test_shared_collection_grants_do_not_leak_between_books_or_add_per_book_queries(self):
        from .library import page_grants

        one, two, outside = self.book(), self.book(), self.book()
        self.collection.resources.add(one, two, outside)
        CustomPermission.objects.create(user=self.member, collection=self.collection, permission_type="online_read")
        self.grant(one, "download")
        with self.assertNumQueries(1):
            grants = page_grants(self.member, [one, two], None)
        self.assertEqual(set(grants), {one.pk, two.pk})
        self.assertEqual(len(grants[one.pk]), 2)
        self.assertEqual(len(grants[two.pk]), 1)
        self.assertIsNone(grants[two.pk][0]["end_date"])

    def test_plan_covers_only_eligible_books_and_expiration_preserves_explicit_grants(self):
        direct, covered = self.book(), self.book(policy="inherit")
        self.grant(direct)
        self.collection.resources.add(direct, covered, self.book(policy="confidential"))
        self.book()
        sub = self.subscribe()
        data = self.client.get(self.url).data
        self.assertEqual(data["subscription"]["days_remaining"], 30)
        self.assertEqual(data["counts"], {"all": 2, "online_read": 2, "download": 2})
        self.assertTrue(all(row["via_plan"] for row in data["results"]))
        sub.plan.is_active = False
        sub.plan.save()
        self.assertEqual(self.client.get(self.url).data["subscription"]["status"], "disabled")
        sub.end_date = self.now
        sub.save()
        data = self.client.get(self.url).data
        self.assertEqual(data["subscription"]["status"], "expired")
        self.assertEqual(data["counts"], {"all": 1, "online_read": 1, "download": 0})

    def test_invalid_assignments_and_unpublished_files_do_not_count(self):
        self.grant(self.book(), revoked_at=self.now)
        self.grant(self.book(), end_date=self.now)
        self.grant(self.book(), is_active=False)
        self.grant(self.book(status="draft"))
        self.grant(self.book(status="archived"))
        future = self.grant(self.book())
        future.start_date = self.now + timedelta(days=1)
        future.save()
        missing = self.book()
        self.grant(missing)
        missing.file_path.storage.delete(missing.file_path.name)
        data = self.client.get(self.url).data
        self.assertEqual(data["counts"]["all"], 1)
        self.assertFalse(data["results"][0]["file_available"])

    def test_paginated_search_matches_authors_and_preserves_totals(self):
        for i in range(7):
            self.grant(self.book(str(i)))
        newest = self.book("کیمیاگر")
        newest.authors.add(Author.objects.create(name="کوئلیو"))
        self.grant(newest, "download")
        page = self.client.get(self.url).data
        self.assertEqual((len(page["results"]), page["pages"]), (6, 2))
        tail = self.client.get(self.url, {"page": 2}).data
        self.assertEqual(len(tail["results"]), 2)
        for term in ("كوئلیو", "کیمیاگر"):
            result = self.client.get(self.url, {"search": term, "access": "download"}).data
            self.assertEqual((result["matched"], result["counts"]["all"]), (1, 8))
            self.assertEqual(result["results"][0]["authors"], ["کوئلیو"])
        self.assertEqual(self.client.get(self.url, {"access": "invalid"}).status_code, 400)
