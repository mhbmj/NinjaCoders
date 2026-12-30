import tempfile
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from access.models import CustomPermission
from subscriptions.models import SubscriptionPlan, UserSubscription
from .models import Collection, DigitalResource


class RevocationTakesEffectOnNextRequestTests(APITestCase):
    """تغییر دسترسی وسط مطالعه و بعد از صدور لینک دانلود."""

    def setUp(self):
        cache.clear()
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        self.reader = get_user_model().objects.create_user("reader", "reader@example.org")
        self.book = DigitalResource.objects.create(
            created_by=self.reader, status="published", access_policy="members", file_type="pdf"
        )
        self.book.file_path.save("internal.pdf", ContentFile(b"0123456789"))
        # توکن واقعی، تا بررسی وضعیت حساب هم اجرا شود.
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.reader)}")

    def subscribe(self):
        now = timezone.now()
        plan = SubscriptionPlan.objects.create(title="plan", duration_days=30, price=1, download_limit=5)
        collection = Collection.objects.create(title="books", created_by=self.reader)
        collection.resources.add(self.book)
        plan.collections.add(collection)
        return UserSubscription.objects.create(
            user=self.reader, plan=plan, status="active", start_date=now, end_date=now + timedelta(days=30)
        )

    def grant(self, operation):
        return CustomPermission.objects.create(user=self.reader, resource=self.book, permission_type=operation)

    def open_book_and_link(self):
        start = self.client.post(reverse("resource-read", args=[self.book.pk]))
        self.assertEqual(start.status_code, 200, start.data)
        link = self.client.post(reverse("resource-download-link", args=[self.book.pk]))
        self.assertEqual(link.status_code, 200, link.data)
        headers = {"X-Read-Ticket": start.data["read_ticket"], "Range": "bytes=0-3"}
        self.assertEqual(self.client.get(start.data["content_url"], headers=headers).status_code, 206)
        return start.data["content_url"], headers, link.data["download_url"]

    def assert_both_denied(self, opened, statuses):
        content_url, headers, download_url = opened
        self.assertIn(self.client.get(content_url, headers=headers).status_code, statuses)
        self.assertIn(self.client.get(download_url).status_code, statuses)

    def test_canceled_subscription(self):
        subscription = self.subscribe()
        opened = self.open_book_and_link()
        subscription.status = "canceled"
        subscription.save()
        self.assert_both_denied(opened, (403,))

    def test_expired_subscription(self):
        subscription = self.subscribe()
        opened = self.open_book_and_link()
        subscription.start_date = timezone.now() - timedelta(days=2)
        subscription.end_date = timezone.now() - timedelta(days=1)
        subscription.save()
        self.assert_both_denied(opened, (403,))

    def test_expired_permission(self):
        grants = [self.grant("online_read"), self.grant("download")]
        opened = self.open_book_and_link()
        for grant in grants:
            grant.start_date = timezone.now() - timedelta(days=2)
            grant.end_date = timezone.now() - timedelta(days=1)
            grant.save()
        self.assert_both_denied(opened, (403,))

    def test_blocked_account(self):
        self.subscribe()
        opened = self.open_book_and_link()
        self.reader.account_status = "blocked"
        self.reader.save()
        self.assert_both_denied(opened, (401, 403))
