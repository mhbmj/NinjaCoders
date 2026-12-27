import shutil
import tempfile
import uuid
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from access.models import CustomPermission
from subscriptions.models import SubscriptionPlan, UserSubscription

from .models import Category, DigitalResource, Publisher

User = get_user_model()
PASSWORD = "Zq7!rT4mWx"
TEMP_MEDIA = tempfile.mkdtemp()

POLICIES = ("public", "members", "confidential")
STATUSES = ("published", "draft", "archived")
ALL_RESOURCES = {(p, s) for p in POLICIES for s in STATUSES}
MEMBER_VISIBLE = {("public", "published"), ("members", "published")}
WITH_CONFIDENTIAL = MEMBER_VISIBLE | {("confidential", "published")}


def make_user(username, role="MEMBER", account_status="active"):
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password=PASSWORD,
        role=role,
        account_status=account_status,
    )


@override_settings(MEDIA_ROOT=TEMP_MEDIA)
class ResourceAccessWiringTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP_MEDIA, ignore_errors=True)

    def setUp(self):
        self.librarian = make_user("lib", role="LIBRARIAN")
        self.category = Category.objects.create(name="Wiring Category", slug="wiring-category")
        self.publisher = Publisher.objects.create(name="Wiring Publisher")

        self.resources = {}
        for policy in POLICIES:
            for status in STATUSES:
                self.resources[(policy, status)] = self.create_resource(policy, status)

        self.users = self.build_users()
        self.expected = {
            "guest": {("public", "published")},
            "member": MEMBER_VISIBLE,
            "subscribed": MEMBER_VISIBLE,
            "researcher": MEMBER_VISIBLE,
            "member_permitted": WITH_CONFIDENTIAL,
            "researcher_permitted": WITH_CONFIDENTIAL,
            "permitted_on_draft": MEMBER_VISIBLE,
            "download_only_permission": MEMBER_VISIBLE,
            "preview_only": MEMBER_VISIBLE,
            "librarian": ALL_RESOURCES,
            "admin": ALL_RESOURCES,
            "superuser": ALL_RESOURCES,
        }

    def create_resource(self, policy, status):
        resource = DigitalResource.objects.create(
            title=f"{policy}-{status}-book",
            publisher=self.publisher,
            category=self.category,
            publication_year=2025,
            language="en",
            file_path="resources/test.pdf",
            file_type="pdf",
            file_size=100,
            file_hash=uuid.uuid4().hex + uuid.uuid4().hex,
            status=status,
            access_policy=policy,
            created_by=self.librarian,
        )
        resource.cover_image.save("cover.png", ContentFile(b"fake-image-bytes"), save=True)
        return resource

    def grant(self, user, key, operation, **kwargs):
        return CustomPermission.objects.create(
            user=user,
            resource=self.resources[key],
            permission_type=operation,
            **kwargs,
        )

    def build_users(self):
        users = {"guest": None}
        users["member"] = make_user("member")

        subscribed = make_user("subscribed")
        plan = SubscriptionPlan.objects.create(
            title="plan", duration_days=90, price=Decimal("100.00"), download_limit=10
        )
        now = timezone.now()
        UserSubscription.objects.create(
            user=subscribed,
            plan=plan,
            status="active",
            start_date=now - timedelta(days=5),
            end_date=now + timedelta(days=30),
        )
        users["subscribed"] = subscribed

        users["researcher"] = make_user("researcher", role="RESEARCHER")

        member_permitted = make_user("member_permitted")
        self.grant(member_permitted, ("confidential", "published"), "view_metadata")
        users["member_permitted"] = member_permitted

        researcher_permitted = make_user("researcher_permitted", role="RESEARCHER")
        self.grant(researcher_permitted, ("confidential", "published"), "view_metadata")
        users["researcher_permitted"] = researcher_permitted

        on_draft = make_user("permitted_on_draft")
        self.grant(on_draft, ("confidential", "draft"), "view_metadata")
        users["permitted_on_draft"] = on_draft

        download_only = make_user("download_only_permission")
        self.grant(download_only, ("confidential", "published"), "download")
        users["download_only_permission"] = download_only

        users["preview_only"] = make_user("preview_only")
        self.grant(users["preview_only"], ("confidential", "published"), "preview")

        users["librarian"] = self.librarian
        users["admin"] = make_user("boss", role="ADMIN")
        users["superuser"] = User.objects.create_superuser("root", "root@example.com", PASSWORD)
        return users

    def login(self, name):
        user = self.users[name]
        if user is None:
            self.client.credentials()
            return
        token = str(RefreshToken.for_user(user).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def ids_for(self, keys):
        return {self.resources[key].pk for key in keys}

    def cover_url(self, resource):
        return reverse("resource-cover", kwargs={"path": Path(resource.cover_image.name).name})

    def test_status_filter_respects_visibility_search_and_pagination(self):
        url = reverse("resource-list-create")
        self.login("librarian")
        result = self.client.get(url, {"status": "draft", "page_size": 1, "page": 2})
        self.assertEqual(result.data["count"], 3)
        self.assertEqual(result.data["results"][0]["status"], "draft")
        result = self.client.get(url, {"status": "draft", "search": "public"})
        self.assertEqual(result.data["count"], 1)
        self.assertEqual(self.client.get(url, {"status": "other"}).status_code, 400)
        self.login("guest")
        self.assertEqual(self.client.get(url, {"status": "draft"}).data["count"], 0)

    def test_list_returns_only_accessible_resources(self):
        for name, keys in self.expected.items():
            with self.subTest(user=name):
                self.login(name)
                res = self.client.get(reverse("resource-list-create"), {"page_size": 50})
                self.assertEqual(res.status_code, 200)
                self.assertEqual({item["id"] for item in res.data["results"]}, self.ids_for(keys))
                self.assertEqual(res.data["count"], len(keys))

    def test_detail_is_200_for_accessible_and_404_for_hidden_resources(self):
        for name, keys in self.expected.items():
            self.login(name)
            for key, resource in self.resources.items():
                with self.subTest(user=name, resource=key):
                    res = self.client.get(reverse("resource-detail", kwargs={"pk": resource.pk}))
                    self.assertEqual(res.status_code, 200 if key in keys else 404)

    def test_cover_requires_preview_independently_of_metadata(self):
        expected_covers = {
            **self.expected,
            "member_permitted": MEMBER_VISIBLE,
            "researcher_permitted": MEMBER_VISIBLE,
            "preview_only": WITH_CONFIDENTIAL,
        }
        for name, keys in expected_covers.items():
            self.login(name)
            for key, resource in self.resources.items():
                with self.subTest(user=name, resource=key):
                    res = self.client.get(self.cover_url(resource))
                    self.assertEqual(res.status_code, 200 if key in keys else 404)
                    if res.status_code == 200:
                        b"".join(res.streaming_content)

    def test_revoked_or_expired_preview_hides_cover_but_keeps_metadata(self):
        key = ("confidential", "published")
        resource = self.resources[key]
        grant = self.grant(self.users["member_permitted"], key, "preview")
        self.login("member_permitted")
        cover = self.cover_url(resource)
        detail = reverse("resource-detail", args=[resource.pk])

        response = self.client.get(cover)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(b"".join(response.streaming_content), b"fake-image-bytes")
        self.assertIn("no-store", response["Cache-Control"])

        now = timezone.now()
        grant.revoked_at = now
        grant.save()
        self.assertEqual(self.client.get(cover).status_code, 404)
        self.assertEqual(self.client.get(detail).status_code, 200)

        grant.revoked_at = None
        grant.start_date = now - timedelta(days=2)
        grant.end_date = now - timedelta(days=1)
        grant.save()
        self.assertEqual(self.client.get(cover).status_code, 404)
        self.assertEqual(self.client.get(detail).status_code, 200)

    def test_search_never_reveals_hidden_resources(self):
        for name, keys in self.expected.items():
            self.login(name)
            with self.subTest(user=name, search="book"):
                res = self.client.get(
                    reverse("resource-list-create"), {"search": "book", "page_size": 50}
                )
                self.assertEqual({item["id"] for item in res.data["results"]}, self.ids_for(keys))
                self.assertEqual(res.data["count"], len(keys))
            for key, resource in self.resources.items():
                with self.subTest(user=name, search=resource.title):
                    res = self.client.get(
                        reverse("resource-list-create"), {"search": resource.title}
                    )
                    self.assertEqual(res.data["count"], 1 if key in keys else 0)

    def test_revoked_expired_or_other_operation_permission_does_not_expose_resource(self):
        key = ("confidential", "published")
        user = make_user("temp_user")
        self.users["temp_user"] = user
        url = reverse("resource-detail", kwargs={"pk": self.resources[key].pk})

        permission = self.grant(user, key, "view_metadata")
        self.login("temp_user")
        self.assertEqual(self.client.get(url).status_code, 200)

        permission.is_active = False
        permission.save()
        self.assertEqual(self.client.get(url).status_code, 404)

        now = timezone.now()
        permission.is_active = True
        permission.start_date = now - timedelta(days=2)
        permission.end_date = now - timedelta(days=1)
        permission.save()
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_blocked_account_is_rejected_even_for_public_listing(self):
        blocked = make_user("blocked_member", account_status="blocked")
        self.users["blocked"] = blocked
        self.login("blocked")
        res = self.client.get(reverse("resource-list-create"))
        self.assertEqual(res.status_code, 403)