from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.core.exceptions import ValidationError
from django.db.models import ProtectedError

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .models import SubscriptionPlan, UserSubscription

User = get_user_model()
PASSWORD = "Zq7!rT4mWx"


def make_user(username="ali", account_status="active"):
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password=PASSWORD,
        account_status=account_status,
    )


def login_as(client, user):
    token = str(RefreshToken.for_user(user).access_token)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")


def make_plan(**kwargs):
    data = {
        "title": "3-month plan",
        "duration_days": 90,
        "price": Decimal("400000.00"),
        "download_limit": 30,
        "is_active": True,
    }
    data.update(kwargs)
    return SubscriptionPlan.objects.create(**data)


def make_subscription(user, plan, status="active", days_left=30):
    now = timezone.now()
    return UserSubscription.objects.create(
        user=user,
        plan=plan,
        status=status,
        start_date=now - timedelta(days=60),
        end_date=now + timedelta(days=days_left),
    )


class PlanListTests(APITestCase):
    def test_guest_can_list_active_plans(self):
        make_plan(title="active plan")
        res = self.client.get(reverse("subscription-plans"))
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["results"]), 1)
        self.assertEqual(res.data["results"][0]["title"], "active plan")

    def test_inactive_plans_are_hidden(self):
        make_plan(title="old plan", is_active=False)
        res = self.client.get(reverse("subscription-plans"))
        self.assertEqual(res.data["results"], [])

    def test_price_is_returned_as_string(self):
        make_plan()
        res = self.client.get(reverse("subscription-plans"))
        self.assertEqual(res.data["results"][0]["price"], "400000.00")

    def test_invalid_token_does_not_block_public_plan_list(self):
        make_plan()
        self.client.credentials(HTTP_AUTHORIZATION="Bearer invalid.token.value")
        res = self.client.get(reverse("subscription-plans"))
        self.assertEqual(res.status_code, 200)


class MySubscriptionTests(APITestCase):
    def setUp(self):
        self.url = reverse("subscription-me")
        self.user = make_user("ali")
        self.plan = make_plan()

    def test_requires_authentication(self):
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 401)
        self.assertIn("code", res.data)

    def test_user_without_subscription(self):
        login_as(self.client, self.user)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data, {"has_subscription": False, "subscription": None})

    def test_active_subscription(self):
        make_subscription(self.user, self.plan, days_left=30)
        login_as(self.client, self.user)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["has_subscription"])
        sub = res.data["subscription"]
        self.assertEqual(sub["status"], "active")
        self.assertEqual(sub["days_remaining"], 30)
        self.assertEqual(sub["plan"]["title"], "3-month plan")

    def test_subscription_expires_by_server_time(self):
        # در دیتابیس هنوز active است ولی تاریخ پایانش گذشته
        make_subscription(self.user, self.plan, status="active", days_left=-1)
        login_as(self.client, self.user)
        sub = self.client.get(self.url).data["subscription"]
        self.assertEqual(sub["status"], "expired")
        self.assertEqual(sub["days_remaining"], 0)

    def test_canceled_subscription(self):
        make_subscription(self.user, self.plan, status="canceled", days_left=30)
        login_as(self.client, self.user)
        sub = self.client.get(self.url).data["subscription"]
        self.assertEqual(sub["status"], "canceled")
        self.assertEqual(sub["days_remaining"], 0)

    def test_user_sees_only_own_subscription(self):
        other = make_user("other")
        make_subscription(other, self.plan)
        login_as(self.client, self.user)
        res = self.client.get(self.url)
        self.assertFalse(res.data["has_subscription"])

    def test_blocked_user_gets_403(self):
        login_as(self.client, self.user)
        self.user.account_status = "blocked"
        self.user.save()
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 403)


class SubscriptionConstraintTests(APITestCase):
    def test_only_one_active_subscription_per_user(self):
        user = make_user("ali")
        plan = make_plan()
        make_subscription(user, plan, status="active")
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                make_subscription(user, plan, status="active")

    def test_user_can_have_old_inactive_subscriptions(self):
        user = make_user("ali")
        plan = make_plan()
        make_subscription(user, plan, status="expired", days_left=-5)
        make_subscription(user, plan, status="active")
        self.assertEqual(UserSubscription.objects.filter(user=user).count(), 2)


class PlanRuleTests(APITestCase):
    def test_plan_with_zero_or_negative_duration_is_rejected_by_database(self):
        for days in (0, -1):
            with self.subTest(duration_days=days):
                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        make_plan(duration_days=days)

    def test_plan_validation_rejects_zero_duration(self):
        plan = SubscriptionPlan(
            title="bad plan",
            duration_days=0,
            price=Decimal("1.00"),
            download_limit=1,
        )
        with self.assertRaises(ValidationError):
            plan.full_clean()

    def test_plan_with_subscriptions_cannot_be_deleted(self):
        user = make_user("ali")
        plan = make_plan()
        make_subscription(user, plan)
        with self.assertRaises(ProtectedError):
            plan.delete()
        self.assertTrue(SubscriptionPlan.objects.filter(pk=plan.pk).exists())

    def test_changing_plan_does_not_change_existing_subscription(self):
        user = make_user("ali")
        plan = make_plan()
        subscription = make_subscription(user, plan, days_left=30)
        end_before = subscription.end_date
        plan.duration_days = 10
        plan.save()
        subscription.refresh_from_db()
        self.assertEqual(subscription.end_date, end_before)


def make_subscription_between(user, plan, start_days, end_days, status="active"):
    now = timezone.now()
    return UserSubscription.objects.create(
        user=user,
        plan=plan,
        status=status,
        start_date=now + timedelta(days=start_days),
        end_date=now + timedelta(days=end_days),
    )


class SubscriptionTimeRuleTests(APITestCase):
    def setUp(self):
        self.url = reverse("subscription-me")
        self.user = make_user("ali")
        self.plan = make_plan()

    def test_future_subscription_is_not_active(self):
        make_subscription_between(self.user, self.plan, 5, 35)
        login_as(self.client, self.user)
        sub = self.client.get(self.url).data["subscription"]
        self.assertEqual(sub["status"], "scheduled")
        self.assertEqual(sub["days_remaining"], 0)

    def test_future_subscription_is_shown_instead_of_old_expired_one(self):
        make_subscription_between(
            self.user, self.plan, -90, -10, status="expired"
        )
        upcoming = make_subscription_between(self.user, self.plan, 5, 35)
        login_as(self.client, self.user)
        sub = self.client.get(self.url).data["subscription"]
        self.assertEqual(sub["id"], upcoming.id)
        self.assertEqual(sub["status"], "scheduled")

    def test_subscription_status_changes_exactly_at_start_and_end(self):
        start = timezone.now() + timedelta(hours=1)
        sub = UserSubscription.objects.create(
            user=self.user,
            plan=self.plan,
            status="active",
            start_date=start,
            end_date=start + timedelta(days=30),
        )
        self.assertEqual(sub.effective_status, "scheduled")
        with mock.patch("django.utils.timezone.now", return_value=start):
            self.assertEqual(sub.effective_status, "active")
        with mock.patch("django.utils.timezone.now", return_value=sub.end_date):
            self.assertEqual(sub.effective_status, "expired")

    def test_end_date_must_be_after_start_date(self):
        for end_days in (0, -1):
            with self.subTest(end_days=end_days):
                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        make_subscription_between(
                            self.user, self.plan, 0, end_days
                        )