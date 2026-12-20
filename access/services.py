from collections import namedtuple

from django.db.models import Q
from django.utils import timezone

from subscriptions.models import UserSubscription

from .models import CustomPermission

VIEW_METADATA = CustomPermission.PermissionType.VIEW_METADATA
PREVIEW = CustomPermission.PermissionType.PREVIEW
ONLINE_READ = CustomPermission.PermissionType.ONLINE_READ
DOWNLOAD = CustomPermission.PermissionType.DOWNLOAD

OPERATIONS = (VIEW_METADATA, PREVIEW, ONLINE_READ, DOWNLOAD)
LIGHT_OPERATIONS = (VIEW_METADATA, PREVIEW)

# نقش‌هایی که منابع را مدیریت می‌کنند. دامنه‌ی دقیق کتابدار هنوز سؤال باز است.
MANAGER_ROLES = ("ADMIN", "LIBRARIAN")

STATUS_PUBLISHED = "published"
POLICY_PUBLIC = "public"
POLICY_MEMBERS = "members"
POLICY_CONFIDENTIAL = "confidential"

AccessDecision = namedtuple("AccessDecision", ["allowed", "reason"])


def _allow(reason):
    return AccessDecision(True, reason)


def _deny(reason):
    return AccessDecision(False, reason)


def _account_is_active(user):
    return bool(user.is_active) and getattr(user, "account_status", "active") == "active"


def has_covering_subscription(user, resource):
    """
    اشتراک فعال با زمان سرور: start_date <= الان < end_date.
    فعلاً هر اشتراک فعال همه‌ی منابع members را پوشش می‌دهد.
    بعد از آمدن مدل Collection، پوشش به مجموعه‌های طرح محدود می‌شود.
    """
    now = timezone.now()
    return UserSubscription.objects.filter(
        user=user,
        status=UserSubscription.Status.ACTIVE,
        start_date__lte=now,
        end_date__gt=now,
    ).exists()


def has_custom_permission(user, resource, operation):
    """
    مجوز اختصاصی معتبر برای همین عملیات: فعال، لغو نشده، شروع‌شده و منقضی‌نشده.
    مستقل از اشتراک است. مجوز می‌تواند مستقیم برای کاربر یا برای یکی از گروه‌های او باشد.
    """
    now = timezone.now()
    group_ids = user.groups.values_list("id", flat=True)
    return (
        CustomPermission.objects.filter(
            resource_id=resource.pk,
            permission_type=operation,
            is_active=True,
            revoked_at__isnull=True,
            start_date__lte=now,
        )
        .filter(Q(end_date__isnull=True) | Q(end_date__gt=now))
        .filter(Q(user=user) | Q(group__in=group_ids))
        .exists()
    )


def check_access(user, resource, operation):
    """
    ترتیب بررسی: وضعیت حساب، وضعیت انتشار منبع، سیاست منبع، اشتراک، مجوز اختصاصی.
    خروجی: AccessDecision(allowed, reason)
    """
    if operation not in OPERATIONS:
        raise ValueError(f"عملیات نامعتبر: {operation}")

    authenticated = bool(user is not None and user.is_authenticated)

    if authenticated and not _account_is_active(user):
        return _deny("account_inactive")

    is_manager = authenticated and getattr(user, "role", None) in MANAGER_ROLES

    if resource.status != STATUS_PUBLISHED:
        if is_manager:
            return _allow("manager")
        return _deny("resource_unavailable")

    if is_manager:
        return _allow("manager")

    policy = resource.access_policy

    if policy == POLICY_PUBLIC:
        if operation in LIGHT_OPERATIONS:
            return _allow("public")
        if authenticated:
            return _allow("public_member")
        return _deny("login_required")

    if policy == POLICY_MEMBERS:
        if not authenticated:
            return _deny("login_required")
        if operation in LIGHT_OPERATIONS:
            return _allow("member")
        if has_covering_subscription(user, resource):
            return _allow("subscription")
        if has_custom_permission(user, resource, operation):
            return _allow("custom_permission")
        return _deny("subscription_required")

    if policy == POLICY_CONFIDENTIAL:
        if not authenticated:
            return _deny("login_required")
        if has_custom_permission(user, resource, operation):
            return _allow("custom_permission")
        return _deny("permission_required")

    return _deny("resource_unavailable")


def can_access(user, resource, operation):
    return check_access(user, resource, operation).allowed