from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from audit.models import AuditLog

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


class AdminSubscriptionBase(APITestCase):
    def setUp(self):
        self.admin = make_user("boss", role="ADMIN")
        self.member = make_user("ali")
        self.plan = make_plan("3-month", 90)
        use_token(self.client, self.admin)

    def activate(self, user_id=None, plan_id=None, key="key-1"):
        data = {
            "user_id": user_id if user_id is not None else self.member.pk,
            "plan_id": plan_id if plan_id is not None else self.plan.pk,
        }
        extra = {"HTTP_IDEMPOTENCY_KEY": key} if key else {}
        return self.client.post(
            reverse("admin-subscription-create"), data, format="json", **extra
        )

    def renew(self, sub_id, key="renew-1", data=None):
        extra = {"HTTP_IDEMPOTENCY_KEY": key} if key else {}
        return self.client.post(
            reverse("admin-subscription-renew", args=[sub_id]),
            data or {},
            format="json",
            **extra,
        )

    def cancel(self, sub_id):
        return self.client.post(
            reverse("admin-subscription-cancel", args=[sub_id]), {}, format="json"
        )


class ActivationTests(AdminSubscriptionBase):
    def test_lifecycle_and_replays_leave_exactly_three_audit_events(self):
        pk = self.activate().data["id"]
        self.assertEqual(self.activate().data["id"], pk)
        self.assertEqual(self.renew(pk).status_code, 200)
        self.assertEqual(self.renew(pk).status_code, 200)
        self.assertEqual(self.cancel(pk).status_code, 200)
        self.assertEqual(self.cancel(pk).status_code, 409)
        events = AuditLog.objects.filter(actor=self.admin, target_id=pk).order_by("pk")
        self.assertEqual(list(events.values_list("action_type", flat=True)), [
            "subscription.activate", "subscription.renew", "subscription.cancel",
        ])

    def test_admin_can_activate_subscription(self):
        res = self.activate()
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["status"], "active")
        sub = UserSubscription.objects.get(pk=res.data["id"])
        self.assertEqual(sub.end_date - sub.start_date, timedelta(days=90))
        self.assertEqual(sub.assigned_by, self.admin)

    def test_same_key_and_input_does_not_create_second_subscription(self):
        first = self.activate(key="same-key")
        second = self.activate(key="same-key")
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)
        self.assertEqual(first.data, second.data)
        self.assertEqual(UserSubscription.objects.filter(user=self.member).count(), 1)
        self.assertEqual(SubscriptionOperation.objects.filter(key="same-key").count(), 1)

    def test_same_key_with_different_input_conflicts(self):
        other_plan = make_plan("other", 30)
        self.activate(key="same-key")
        res = self.activate(plan_id=other_plan.pk, key="same-key")
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "idempotency_conflict")

    def test_second_activation_with_new_key_is_rejected(self):
        self.activate(key="k1")
        res = self.activate(key="k2")
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "already_active")
        self.assertEqual(UserSubscription.objects.filter(user=self.member).count(), 1)

    def test_missing_idempotency_key_is_rejected(self):
        res = self.activate(key=None)
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "idempotency_key_required")
        self.assertEqual(UserSubscription.objects.count(), 0)

    def test_inactive_plan_is_rejected(self):
        plan = make_plan("old", 30, is_active=False)
        res = self.activate(plan_id=plan.pk)
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "invalid_plan")

    def test_unknown_user_and_unknown_plan_return_404(self):
        self.assertEqual(self.activate(user_id=999999, key="a").status_code, 404)
        self.assertEqual(self.activate(plan_id=999999, key="b").status_code, 404)

    def test_invalid_input_returns_errors_key(self):
        res = self.client.post(
            reverse("admin-subscription-create"),
            {"user_id": "abc"},
            format="json",
            HTTP_IDEMPOTENCY_KEY="x",
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "validation_error")
        self.assertIn("user_id", res.data["errors"])

    def test_stale_active_row_is_expired_before_new_activation(self):
        old = make_sub(self.member, self.plan, status="active", start_days=-60, end_days=-1)
        res = self.activate()
        self.assertEqual(res.status_code, 201)
        old.refresh_from_db()
        self.assertEqual(old.status, "expired")


class RenewalTests(AdminSubscriptionBase):
    def test_active_subscription_renews_from_current_end_date(self):
        sub = make_sub(self.member, self.plan, end_days=20)
        end_before = sub.end_date
        res = self.renew(sub.pk)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["renewal_base"], "current_end_date")
        sub.refresh_from_db()
        self.assertEqual(sub.end_date, end_before + timedelta(days=90))

    def test_expired_subscription_renews_from_now(self):
        sub = make_sub(self.member, self.plan, status="expired", start_days=-100, end_days=-10)
        before = timezone.now()
        res = self.renew(sub.pk)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["renewal_base"], "now")
        self.assertEqual(res.data["status"], "active")
        sub.refresh_from_db()
        self.assertGreaterEqual(sub.start_date, before)
        self.assertEqual(sub.end_date - sub.start_date, timedelta(days=90))

    def test_canceled_subscription_renews_from_now(self):
        sub = make_sub(self.member, self.plan, status="canceled")
        res = self.renew(sub.pk)
        self.assertEqual(res.data["renewal_base"], "now")
        sub.refresh_from_db()
        self.assertEqual(sub.status, "active")

    def test_renewal_at_exact_expiry_moment_counts_as_expired(self):
        sub = make_sub(self.member, self.plan, end_days=20)
        with mock.patch("django.utils.timezone.now", return_value=sub.end_date):
            res = self.renew(sub.pk)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["renewal_base"], "now")

    def test_repeated_request_with_same_key_applies_only_once(self):
        sub = make_sub(self.member, self.plan, end_days=20)
        end_before = sub.end_date
        first = self.renew(sub.pk, key="same")
        second = self.renew(sub.pk, key="same")
        self.assertEqual(first.data, second.data)
        sub.refresh_from_db()
        self.assertEqual(sub.end_date, end_before + timedelta(days=90))

    def test_different_keys_are_separate_renewals(self):
        sub = make_sub(self.member, self.plan, end_days=20)
        end_before = sub.end_date
        self.renew(sub.pk, key="one")
        self.renew(sub.pk, key="two")
        sub.refresh_from_db()
        self.assertEqual(sub.end_date, end_before + timedelta(days=180))

    def test_same_key_for_another_subscription_conflicts(self):
        other = make_user("sara")
        sub_a = make_sub(self.member, self.plan)
        sub_b = make_sub(other, self.plan)
        self.renew(sub_a.pk, key="same")
        res = self.renew(sub_b.pk, key="same")
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "idempotency_conflict")

    def test_renewal_with_another_plan_uses_its_duration(self):
        short = make_plan("short", 30)
        sub = make_sub(self.member, self.plan, end_days=20)
        end_before = sub.end_date
        res = self.renew(sub.pk, data={"plan_id": short.pk})
        self.assertEqual(res.status_code, 200)
        sub.refresh_from_db()
        self.assertEqual(sub.plan, short)
        self.assertEqual(sub.end_date, end_before + timedelta(days=30))

    def test_renewal_with_inactive_plan_is_rejected(self):
        old = make_plan("old", 30, is_active=False)
        sub = make_sub(self.member, self.plan)
        res = self.renew(sub.pk, data={"plan_id": old.pk})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "invalid_plan")

    def test_unknown_subscription_returns_404(self):
        res = self.renew(999999)
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.data["code"], "subscription_not_found")

    def test_expired_subscription_cannot_renew_when_user_has_another_active(self):
        old = make_sub(self.member, self.plan, status="expired", start_days=-100, end_days=-10)
        make_sub(self.member, self.plan, status="active")
        res = self.renew(old.pk)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "already_active")


class CancelTests(AdminSubscriptionBase):
    def test_cancel_takes_effect_on_next_request(self):
        sub = make_sub(self.member, self.plan)
        res = self.cancel(sub.pk)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["status"], "canceled")
        use_token(self.client, self.member)
        me = self.client.get(reverse("subscription-me"))
        self.assertEqual(me.data["subscription"]["status"], "canceled")
        self.assertEqual(me.data["subscription"]["days_remaining"], 0)

    def test_cancel_twice_returns_409(self):
        sub = make_sub(self.member, self.plan)
        self.cancel(sub.pk)
        res = self.cancel(sub.pk)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "already_canceled")

    def test_cancel_expired_subscription_returns_409(self):
        sub = make_sub(self.member, self.plan, start_days=-60, end_days=-1)
        res = self.cancel(sub.pk)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "already_expired")

    def test_cancel_unknown_subscription_returns_404(self):
        self.assertEqual(self.cancel(999999).status_code, 404)


class AdminSubscriptionAccessTests(AdminSubscriptionBase):
    def test_non_admin_roles_are_rejected_for_all_operations(self):
        sub = make_sub(self.member, self.plan, end_days=20)
        end_before = sub.end_date
        for role in ("MEMBER", "RESEARCHER", "LIBRARIAN"):
            with self.subTest(role=role):
                user = make_user(f"user_{role.lower()}", role=role)
                use_token(self.client, user)
                self.assertEqual(self.activate(user_id=user.pk, key=f"a-{role}").status_code, 403)
                self.assertEqual(self.renew(sub.pk, key=f"r-{role}").status_code, 403)
                self.assertEqual(self.cancel(sub.pk).status_code, 403)
        sub.refresh_from_db()
        self.assertEqual(sub.end_date, end_before)
        self.assertEqual(sub.status, "active")
        self.assertEqual(SubscriptionOperation.objects.count(), 0)

    def test_subscribed_member_cannot_use_admin_api(self):
        sub = make_sub(self.member, self.plan)
        use_token(self.client, self.member)
        self.assertEqual(self.cancel(sub.pk).status_code, 403)

    def test_anonymous_gets_401(self):
        self.client.credentials()
        self.assertEqual(self.activate().status_code, 401)
        self.assertEqual(self.renew(1).status_code, 401)
        self.assertEqual(self.cancel(1).status_code, 401)