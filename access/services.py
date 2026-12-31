from collections import namedtuple

from django.db.models import Case, Exists, F, OuterRef, Q, Value, When
from django.utils import timezone

from subscriptions.models import UserSubscription

from .models import CustomPermission

VIEW_METADATA = CustomPermission.PermissionType.VIEW_METADATA
PREVIEW = CustomPermission.PermissionType.PREVIEW
ONLINE_READ = CustomPermission.PermissionType.ONLINE_READ
DOWNLOAD = CustomPermission.PermissionType.DOWNLOAD

OPERATIONS = (VIEW_METADATA, PREVIEW, ONLINE_READ, DOWNLOAD)
LIGHT_OPERATIONS = (VIEW_METADATA, PREVIEW)
HEAVY_OPERATIONS = (ONLINE_READ, DOWNLOAD)

# نقش‌هایی که منابع را مدیریت می‌کنند (دسترسی مدیریتی، نه مجوز مطالعه و دانلود)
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


def _is_authenticated(user):
    return bool(user is not None and user.is_authenticated)


def _account_is_active(user):
    return bool(user.is_active) and getattr(user, "account_status", "active") == "active"


def _is_manager(user):
    if getattr(user, "is_superuser", False):
        return True
    return getattr(user, "role", None) in MANAGER_ROLES


def _covered_memberships(user):
    """Only resources in a collection linked to a currently valid plan."""
    from resources.models import CollectionResource

    now = timezone.now()
    plans = UserSubscription.objects.filter(
        user=user,
        plan__is_active=True,
        status=UserSubscription.Status.ACTIVE,
        start_date__lte=now,
        end_date__gt=now,
    ).values("plan_id")
    return CollectionResource.objects.filter(collection__subscription_plans__in=plans)


def active_personal_permissions(user):
    """
    مجوزهای اختصاصی معتبر: فعال، لغو نشده، شروع‌شده و منقضی‌نشده.
    مستقل از اشتراک است. مجوز می‌تواند مستقیم برای کاربر یا برای یکی از گروه‌های او باشد.
    منبع واحد قاعده‌ی اعتبار؛ هم can_access و هم accessible_resources از همین استفاده می‌کنند.
    """
    if not _is_authenticated(user) or not _account_is_active(user):
        return CustomPermission.objects.none()
    now = timezone.now()
    group_ids = user.groups.values_list("id", flat=True)
    return (
        CustomPermission.objects.filter(
            is_active=True,
            revoked_at__isnull=True,
            start_date__lte=now,
        )
        .filter(Q(end_date__isnull=True) | Q(end_date__gt=now))
        .filter(Q(user=user) | Q(group__in=group_ids))
    )


def _valid_permissions(user, operation):
    return active_personal_permissions(user).filter(permission_type=operation)


def has_covering_subscription(user, resource):
    if not _is_authenticated(user) or not _account_is_active(user):
        return False
    return _covered_memberships(user).filter(resource_id=resource.pk).exists()


def _permitted_resources(user, operation):
    from resources.models import CollectionResource

    grants = _valid_permissions(user, operation)
    memberships = CollectionResource.objects.filter(
        collection_id__in=grants.values("collection_id")
    )
    # Subqueries keep one row per resource even with multiple matching collections.
    return Q(pk__in=grants.values("resource_id")) | Q(pk__in=memberships.values("resource_id"))


def has_custom_permission(user, resource, operation):
    return _valid_permissions(user, operation).filter(
        Q(resource_id=resource.pk) | Q(collection__resources__pk=resource.pk)
    ).exists()


def personal_library_resources(user, queryset):
    """Only explicit reading/download grants and active plan coverage form the shelf.

    A public policy or staff role can enable an action, but is not a personal
    assignment. Confidential titles still require metadata visibility.
    """
    if not _is_authenticated(user) or not _account_is_active(user):
        return queryset.none()
    visible = accessible_resources(user, queryset, VIEW_METADATA)
    covered = Q(effective_policy=POLICY_MEMBERS, pk__in=_covered_memberships(user).values("resource_id"))
    assigned = _permitted_resources(user, ONLINE_READ) | _permitted_resources(user, DOWNLOAD)
    return visible.filter(covered | assigned).annotate(
        via_plan=covered,
        online_read=Q(pk__in=accessible_resources(user, queryset, ONLINE_READ).values("pk")),
        download=Q(pk__in=accessible_resources(user, queryset, DOWNLOAD).values("pk")),
    )


def check_access(user, resource, operation):
    """
    ترتیب بررسی: وضعیت حساب، نقش مدیریتی، وضعیت انتشار منبع، سیاست منبع، اشتراک، مجوز اختصاصی.
    خروجی: AccessDecision(allowed, reason)
    """
    if operation not in OPERATIONS:
        raise ValueError(f"عملیات نامعتبر: {operation}")

    authenticated = _is_authenticated(user)

    if authenticated and not _account_is_active(user):
        return _deny("account_inactive")

    policy = resource.effective_access_policy if resource.access_policy == "inherit" else resource.access_policy

    if authenticated and _is_manager(user):
        # مدیر و کتابدار مشخصات و پیش‌نمایش همه‌ی منابع را برای مدیریت می‌بینند.
        # ولی مطالعه و دانلود منبع محرمانه مجوز اختصاصی معتبر همان عملیات می‌خواهد.
        if operation in HEAVY_OPERATIONS and policy == POLICY_CONFIDENTIAL:
            if has_custom_permission(user, resource, operation):
                return _allow("custom_permission")
            return _deny("permission_required")
        return _allow("manager")

    if resource.status != STATUS_PUBLISHED:
        return _deny("resource_unavailable")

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


def with_effective_policy(queryset):
    from resources.models import CollectionResource

    groups = CollectionResource.objects.filter(resource_id=OuterRef("pk"))
    return queryset.alias(effective_policy=Case(
        When(~Q(access_policy="inherit"), then=F("access_policy")),
        When(Exists(groups.filter(collection__is_confidential=True)), then=Value(POLICY_CONFIDENTIAL)),
        When(Exists(groups), then=Value(POLICY_MEMBERS)),
        default=Value(POLICY_CONFIDENTIAL),
    ))


def accessible_resources(user, queryset, operation):
    """
    همان قاعده‌ی can_access، ولی روی یک queryset از DigitalResource.
    برای فهرست، جست‌وجو، شمارش و پیشنهادها: فقط منابعی برمی‌گردد که can_access برایشان True است.
    """
    if operation not in OPERATIONS:
        raise ValueError(f"عملیات نامعتبر: {operation}")

    authenticated = _is_authenticated(user)

    queryset = with_effective_policy(queryset)
    if authenticated and not _account_is_active(user):
        return queryset.none()

    if authenticated and _is_manager(user):
        if operation in LIGHT_OPERATIONS:
            return queryset
        return queryset.filter(
            ~Q(effective_policy=POLICY_CONFIDENTIAL) | _permitted_resources(user, operation)
        )

    published = queryset.filter(status=STATUS_PUBLISHED)

    if not authenticated:
        if operation in LIGHT_OPERATIONS:
            return published.filter(effective_policy=POLICY_PUBLIC)
        return published.none()

    permitted = _permitted_resources(user, operation)

    conditions = Q(effective_policy=POLICY_PUBLIC)
    conditions |= Q(effective_policy=POLICY_CONFIDENTIAL) & permitted
    if operation in LIGHT_OPERATIONS:
        conditions |= Q(effective_policy=POLICY_MEMBERS)
    else:
        covered = Q(pk__in=_covered_memberships(user).values("resource_id"))
        conditions |= Q(effective_policy=POLICY_MEMBERS) & (permitted | covered)

    return published.filter(conditions)
