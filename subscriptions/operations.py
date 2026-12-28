import hashlib
import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, transaction
from django.utils import timezone
from rest_framework.renderers import JSONRenderer

from audit.models import record_action

from .models import SubscriptionOperation, SubscriptionPlan, UserSubscription

User = get_user_model()
Status = UserSubscription.Status


class SubscriptionError(Exception):
    def __init__(self, status, code, detail, errors=None):
        super().__init__(detail)
        self.status = status
        self.code = code
        self.detail = detail
        self.errors = errors


def make_request_hash(**parts):
    raw = json.dumps(parts, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _lock_idempotency_key(key):
    """
    روی PostgreSQL، درخواست‌های هم‌زمان با یک کلید را پشت‌سرهم اجرا می‌کند.
    قفل تا پایان transaction نگه داشته می‌شود.
    """
    if connection.vendor != "postgresql":
        return
    lock_id = int(hashlib.sha256(key.encode("utf-8")).hexdigest()[:15], 16)
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [lock_id])


def _get_active_plan(plan_id):
    try:
        plan = SubscriptionPlan.objects.get(pk=plan_id)
    except SubscriptionPlan.DoesNotExist:
        raise SubscriptionError(404, "plan_not_found", "طرح پیدا نشد.")
    if not plan.is_active:
        raise SubscriptionError(400, "invalid_plan", "این طرح فعال نیست.")
    return plan


def _lock_user(user_id):
    try:
        return User.objects.select_for_update().get(pk=user_id)
    except User.DoesNotExist:
        raise SubscriptionError(404, "user_not_found", "کاربر پیدا نشد.")


def _expire_stale_subscriptions(user, now):
    """اشتراک‌هایی که در دیتابیس active هستند ولی تاریخ پایانشان گذشته."""
    UserSubscription.objects.filter(
        user=user, status=Status.ACTIVE, end_date__lte=now
    ).update(status=Status.EXPIRED)


def activate_subscription(admin, user_id, plan_id):
    """باید داخل transaction.atomic صدا زده شود."""
    plan = _get_active_plan(plan_id)
    user = _lock_user(user_id)
    now = timezone.now()
    _expire_stale_subscriptions(user, now)
    if UserSubscription.objects.filter(user=user, status=Status.ACTIVE).exists():
        raise SubscriptionError(
            409,
            "already_active",
            "این کاربر اشتراک فعال دارد. برای ادامه از تمدید استفاده کنید.",
        )
    return UserSubscription.objects.create(
        user=user,
        plan=plan,
        status=Status.ACTIVE,
        start_date=now,
        end_date=now + timedelta(days=plan.duration_days),
        assigned_by=admin,
    )


def renew_subscription(admin, subscription_id, plan_id=None):
    """باید داخل transaction.atomic صدا زده شود. خروجی: (اشتراک، مبنای تمدید)."""
    try:
        user_id = UserSubscription.objects.values_list("user_id", flat=True).get(
            pk=subscription_id
        )
    except UserSubscription.DoesNotExist:
        raise SubscriptionError(404, "subscription_not_found", "اشتراک پیدا نشد.")

    user = _lock_user(user_id)
    subscription = UserSubscription.objects.select_for_update().get(pk=subscription_id)

    plan = subscription.plan if plan_id is None else _get_active_plan(plan_id)
    if not plan.is_active:
        raise SubscriptionError(400, "invalid_plan", "این طرح فعال نیست.")

    now = timezone.now()
    if subscription.effective_status in (Status.ACTIVE, UserSubscription.SCHEDULED):
        # تمدید اشتراک فعال: از پایان اعتبار فعلی
        renewal_base = "current_end_date"
        subscription.end_date = subscription.end_date + timedelta(
            days=plan.duration_days
        )
    else:
        # تمدید اشتراک منقضی یا لغوشده: از زمان فعال‌سازی دوباره
        _expire_stale_subscriptions(user, now)
        others = UserSubscription.objects.filter(
            user=user, status=Status.ACTIVE
        ).exclude(pk=subscription.pk)
        if others.exists():
            raise SubscriptionError(
                409,
                "already_active",
                "این کاربر اشتراک فعال دیگری دارد.",
            )
        renewal_base = "now"
        subscription.status = Status.ACTIVE
        subscription.start_date = now
        subscription.end_date = now + timedelta(days=plan.duration_days)

    subscription.plan = plan
    subscription.save()
    return subscription, renewal_base


def cancel_subscription(admin, subscription_id):
    with transaction.atomic():
        try:
            subscription = UserSubscription.objects.select_for_update().get(
                pk=subscription_id
            )
        except UserSubscription.DoesNotExist:
            raise SubscriptionError(404, "subscription_not_found", "اشتراک پیدا نشد.")
        if subscription.status == Status.CANCELED:
            raise SubscriptionError(409, "already_canceled", "این اشتراک قبلاً لغو شده است.")
        if subscription.effective_status == Status.EXPIRED:
            raise SubscriptionError(409, "already_expired", "این اشتراک منقضی شده است.")
        subscription.status = Status.CANCELED
        subscription.save(update_fields=["status"])
        record_action(admin, "subscription.cancel", subscription)
    return subscription


def _replay(existing, operation, request_hash):
    if existing.operation != operation or existing.request_hash != request_hash:
        raise SubscriptionError(
            409,
            "idempotency_conflict",
            "این کلید قبلاً برای درخواست دیگری استفاده شده است.",
        )
    return existing.response_status, existing.response_body


def run_idempotent(*, key, operation, request_hash, admin, action):
    """
    action باید (status_code, body, subscription) برگرداند.
    اگر همان کلید با همان ورودی دوباره بیاید، نتیجه‌ی قبلی برمی‌گردد و چیزی دوباره اعمال نمی‌شود.
    """
    existing = SubscriptionOperation.objects.filter(key=key).first()
    if existing is not None:
        return _replay(existing, operation, request_hash)

    try:
        with transaction.atomic():
            # درخواست‌های هم‌زمان با همین کلید اینجا منتظر می‌مانند. بعد از گرفتن قفل،
            # کلید دوباره بررسی می‌شود تا درخواست دوم به‌جای خطا، نتیجه‌ی اول را بگیرد.
            _lock_idempotency_key(key)
            existing = SubscriptionOperation.objects.filter(key=key).first()
            if existing is not None:
                return _replay(existing, operation, request_hash)

            status_code, body, subscription = action()
            record_action(admin, f"subscription.{operation}", subscription)
            body = json.loads(JSONRenderer().render(body))
            SubscriptionOperation.objects.create(
                key=key,
                operation=operation,
                request_hash=request_hash,
                subscription=subscription,
                performed_by=admin,
                response_status=status_code,
                response_body=body,
            )
    except IntegrityError:
        # راه پشتیبان برای دیتابیس‌هایی که قفل بالا را ندارند
        existing = SubscriptionOperation.objects.filter(key=key).first()
        if existing is None:
            raise
        return _replay(existing, operation, request_hash)

    return status_code, body