import threading
from datetime import timedelta
from decimal import Decimal
from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .models import SubscriptionOperation, SubscriptionPlan, UserSubscription

User = get_user_model()
PASSWORD = "Zq7!rT4mWx"


def make_user(username, role="MEMBER"):
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password=PASSWORD,
        role=role,
    )


def use_token(client, user):
    token = str(RefreshToken.for_user(user).access_token)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")


def make_plan(title="plan", days=90, is_active=True):
    return SubscriptionPlan.objects.create(
        title=title,
        duration_days=days,
        price=Decimal("100.00"),
        download_limit=10,
        is_active=is_active,
    )


def make_sub(user, plan, status="active", start_days=-10, end_days=20):
    now = timezone.now()
    return UserSubscription.objects.create(
        user=user,
        plan=plan,
        status=status,
        start_date=now + timedelta(days=start_days),
        end_date=now + timedelta(days=end_days),
    )


class AdminSubscriptionListTests(APITestCase):
    def setUp(self):
        self.url = reverse("admin-subscription-list")
        self.admin = make_user("boss", role="ADMIN")
        self.ali = make_user("ali")
        self.sara = make_user("sara")
        self.plan = make_plan()
        use_token(self.client, self.admin)

    def test_list_filters_by_user_and_orders_newest_first(self):
        old = make_sub(self.ali, self.plan, status="expired", start_days=-200, end_days=-110)
        new = make_sub(self.ali, self.plan, status="active", start_days=-10, end_days=80)
        make_sub(self.sara, self.plan)
        res = self.client.get(self.url, {"user_id": self.ali.pk})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 2)
        ids = [item["id"] for item in res.data["results"]]
        self.assertEqual(ids, [new.id, old.id])
        for item in res.data["results"]:
            self.assertEqual(item["user"]["id"], self.ali.pk)

    def test_list_without_filter_returns_all(self):
        make_sub(self.ali, self.plan)
        make_sub(self.sara, self.plan)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 2)

    def test_list_is_paginated(self):
        make_sub(self.ali, self.plan, status="expired", start_days=-300, end_days=-210)
        make_sub(self.ali, self.plan, status="canceled", start_days=-200, end_days=-110)
        make_sub(self.ali, self.plan, status="active")
        res = self.client.get(self.url, {"user_id": self.ali.pk, "page_size": 2})
        self.assertEqual(res.data["count"], 3)
        self.assertEqual(len(res.data["results"]), 2)
        self.assertIsNotNone(res.data["next"])
        second = self.client.get(self.url, {"user_id": self.ali.pk, "page_size": 2, "page": 2})
        self.assertEqual(len(second.data["results"]), 1)

    def test_invalid_user_id_returns_400(self):
        for value in ("abc", "0", "-5", "99999999999999999999"):
            with self.subTest(user_id=value):
                res = self.client.get(self.url, {"user_id": value})
                self.assertEqual(res.status_code, 400)
                self.assertEqual(res.data["code"], "invalid_filter")

    def test_unknown_user_returns_empty_list(self):
        res = self.client.get(self.url, {"user_id": 999999})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 0)
        self.assertEqual(res.data["results"], [])

    def test_list_shows_status_based_on_server_time(self):
        make_sub(self.ali, self.plan, status="active", start_days=-60, end_days=-1)
        res = self.client.get(self.url, {"user_id": self.ali.pk})
        self.assertEqual(res.data["results"][0]["status"], "expired")

    def test_non_admin_cannot_list(self):
        make_sub(self.ali, self.plan)
        use_token(self.client, self.ali)
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_anonymous_cannot_list(self):
        self.client.credentials()
        self.assertEqual(self.client.get(self.url).status_code, 401)


class InvalidInputTests(APITestCase):
    def setUp(self):
        self.admin = make_user("boss", role="ADMIN")
        self.ali = make_user("ali")
        self.plan = make_plan()
        self.sub = make_sub(self.ali, self.plan, end_days=20)
        self.end_before = self.sub.end_date
        use_token(self.client, self.admin)

    def renew(self, payload, key="k-1"):
        return self.client.post(
            reverse("admin-subscription-renew", args=[self.sub.pk]),
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY=key,
        )

    def test_invalid_renewal_bodies_are_rejected_without_any_change(self):
        invalid_bodies = [[], "text", 5, {"plan_id": "abc"}, {"plan_id": 1.5}, {"plan_id": True}]
        for body in invalid_bodies:
            with self.subTest(body=body):
                res = self.renew(body)
                self.assertEqual(res.status_code, 400)
                self.assertEqual(res.data["code"], "validation_error")
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.end_date, self.end_before)
        self.assertEqual(SubscriptionOperation.objects.count(), 0)

    def test_invalid_request_does_not_consume_the_idempotency_key(self):
        self.assertEqual(self.renew([], key="reuse").status_code, 400)
        res = self.renew({}, key="reuse")
        self.assertEqual(res.status_code, 200)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.end_date, self.end_before + timedelta(days=90))

    def test_activation_with_non_object_body_is_rejected(self):
        res = self.client.post(
            reverse("admin-subscription-create"),
            [],
            format="json",
            HTTP_IDEMPOTENCY_KEY="a-1",
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(UserSubscription.objects.count(), 1)

    def test_cancel_with_non_object_body_is_rejected_without_change(self):
        res = self.client.post(
            reverse("admin-subscription-cancel", args=[self.sub.pk]),
            [],
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, "active")


@skipUnless(connection.vendor == "postgresql", "تست هم‌زمانی فقط روی PostgreSQL اجرا می‌شود")
class ConcurrentSubscriptionTests(TransactionTestCase):
    def setUp(self):
        self.admin = make_user("boss", role="ADMIN")
        self.member = make_user("ali")
        self.plan = make_plan("3-month", 90)
        self.token = str(RefreshToken.for_user(self.admin).access_token)

    def run_parallel(self, make_request, workers=4):
        barrier = threading.Barrier(workers)
        results = []

        def worker(index):
            client = APIClient()
            client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token}")
            try:
                barrier.wait(timeout=15)
                response = make_request(client, index)
                results.append((response.status_code, dict(response.data)))
            finally:
                connection.close()

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(workers)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=60)
        self.assertEqual(len(results), workers)
        return results

    def activate(self, client, key):
        return client.post(
            reverse("admin-subscription-create"),
            {"user_id": self.member.pk, "plan_id": self.plan.pk},
            format="json",
            HTTP_IDEMPOTENCY_KEY=key,
        )

    def renew(self, client, sub_id, key):
        return client.post(
            reverse("admin-subscription-renew", args=[sub_id]),
            {},
            format="json",
            HTTP_IDEMPOTENCY_KEY=key,
        )

    def test_parallel_activation_with_same_key_returns_same_result(self):
        results = self.run_parallel(lambda client, i: self.activate(client, "same-key"))
        self.assertEqual({status for status, _ in results}, {201})
        self.assertEqual(len({body["id"] for _, body in results}), 1)
        self.assertEqual(UserSubscription.objects.filter(user=self.member).count(), 1)
        self.assertEqual(SubscriptionOperation.objects.filter(key="same-key").count(), 1)

    def test_parallel_activation_with_different_keys_creates_only_one(self):
        results = self.run_parallel(lambda client, i: self.activate(client, f"key-{i}"))
        statuses = sorted(status for status, _ in results)
        self.assertEqual(statuses, [201, 409, 409, 409])
        self.assertEqual(UserSubscription.objects.filter(user=self.member).count(), 1)
        for status, body in results:
            if status == 409:
                self.assertEqual(body["code"], "already_active")

    def test_parallel_renewal_with_same_key_is_applied_once(self):
        sub = make_sub(self.member, self.plan, end_days=20)
        end_before = sub.end_date
        results = self.run_parallel(lambda client, i: self.renew(client, sub.pk, "same-key"))
        self.assertEqual({status for status, _ in results}, {200})
        sub.refresh_from_db()
        self.assertEqual(sub.end_date, end_before + timedelta(days=90))
        self.assertEqual(SubscriptionOperation.objects.filter(key="same-key").count(), 1)

    def test_parallel_renewals_with_different_keys_are_all_applied(self):
        sub = make_sub(self.member, self.plan, end_days=20)
        end_before = sub.end_date
        results = self.run_parallel(
            lambda client, i: self.renew(client, sub.pk, f"key-{i}"), workers=3
        )
        self.assertEqual({status for status, _ in results}, {200})
        sub.refresh_from_db()
        self.assertEqual(sub.end_date, end_before + timedelta(days=270))