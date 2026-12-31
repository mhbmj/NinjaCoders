import re
from datetime import date, datetime, time, timedelta, timezone as dt_timezone
from zoneinfo import ZoneInfo

from django.contrib.auth import get_user_model
from django.db.models import Count, F, Q
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.utils.urls import remove_query_param, replace_query_param

from accounts.permissions import IsAdminUser
from resources.models import DigitalResource
from resources.reading import private_no_store
from .models import AuditLog, ResourceActivityLog

REPORT_TIMEZONE = "Asia/Tehran"
COUNTERS = {
    "page_views": ResourceActivityLog.Type.VIEW_PAGE,
    "reading_starts": ResourceActivityLog.Type.READ_START,
    "successful_downloads": ResourceActivityLog.Type.DOWNLOAD,
}
PAGE_PARAMS = ("page", "page_size")


class CanViewReports(IsAdminUser):
    message = "اجازه‌ی مشاهده‌ی گزارش‌های مدیریتی را ندارید."


def _fail(field, message):
    raise ValidationError({"errors": {field: [message]}})


def _params(request, extra=()):
    allowed = ("date_from", "date_to", *extra)
    for name, values in request.query_params.lists():
        if name not in allowed:
            _fail(name, "پارامتر ناشناخته است.")
        if len(values) > 1:
            _fail(name, "پارامتر تکراری است.")
    return request.query_params


def _date(params, name):
    value = params.get(name, "")
    if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        try:
            parsed = date.fromisoformat(value)
        except ValueError:
            parsed = None
        if parsed and 1900 <= parsed.year <= 2200:
            return parsed
    _fail(name, "تاریخ را به شکل YYYY-MM-DD وارد کنید.")


def _period(params):
    """بازه‌ی روزهای تهران: شروع شامل، پایان خارج."""
    first, last = _date(params, "date_from"), _date(params, "date_to")
    if last < first:
        _fail("date_to", "تاریخ پایان نباید قبل از تاریخ شروع باشد.")
    zone = ZoneInfo(REPORT_TIMEZONE)

    def midnight(day):
        return datetime.combine(day, time.min, tzinfo=zone).astimezone(dt_timezone.utc)

    return first, last, {"created_at__gte": midnight(first), "created_at__lt": midnight(last + timedelta(days=1))}


def _positive(params, name, default=None):
    value = params.get(name)
    if value is None:
        return default
    if not re.fullmatch(r"[0-9]{1,18}", value) or int(value) == 0:
        _fail(name, "باید یک عدد صحیح مثبت باشد.")
    return int(value)


def _ordering(params, default, fields):
    value = params.get("ordering", default)
    if value.removeprefix("-") not in fields:
        _fail("ordering", "ترتیب نامعتبر است.")
    return value


def _paginate(request, rows):
    page = _positive(request.query_params, "page", 1)
    size = min(_positive(request.query_params, "page_size", 20), 100)
    count = rows.count()
    start = (page - 1) * size
    if page > 1 and start >= count:
        raise NotFound("این صفحه وجود ندارد.")
    url = request.build_absolute_uri()
    previous = None
    if page == 2:
        previous = remove_query_param(url, "page")
    elif page > 2:
        previous = replace_query_param(url, "page", page - 1)
    return {
        "count": count,
        "next": replace_query_param(url, "page", page + 1) if start + size < count else None,
        "previous": previous,
    }, rows[start:start + size]


def _counts():
    return {name: Count("pk", filter=Q(activity_type=kind)) for name, kind in COUNTERS.items()}


@private_no_store
@api_view(["GET"])
@permission_classes([CanViewReports])
def summary(request):
    first, last, period = _period(_params(request))
    users = get_user_model().objects
    statuses = dict(DigitalResource.objects.values_list("status").annotate(total=Count("pk")))
    by_status = {value: statuses.get(value, 0) for value in DigitalResource.Status.values}
    events = ResourceActivityLog.objects.filter(**period)
    views = events.filter(activity_type=ResourceActivityLog.Type.VIEW_PAGE, user__isnull=False)
    return Response({
        "generated_at": timezone.now(),
        "current": {
            "users_total": users.count(),
            "users_active": users.filter(is_active=True, account_status="active").count(),
            "resources_total": sum(by_status.values()),
            "by_status": by_status,
        },
        "period": {
            "date_from": first,
            "date_to": last,
            "timezone": REPORT_TIMEZONE,
            "users_registered": users.filter(
                date_joined__gte=period["created_at__gte"], date_joined__lt=period["created_at__lt"]
            ).count(),
            "resources_created": DigitalResource.objects.filter(**period).count(),
            "unique_authenticated_visitors": views.values("user_id").distinct().count(),
            **events.aggregate(**_counts()),
        },
    })


@private_no_store
@api_view(["GET"])
@permission_classes([CanViewReports])
def popular_resources(request):
    params = _params(request, ("ordering", *PAGE_PARAMS))
    _, _, period = _period(params)
    ordering = _ordering(params, "-page_views", COUNTERS)
    rows = (
        ResourceActivityLog.objects.filter(**period)
        .values("resource_id", title=F("resource__title"))
        .annotate(**_counts())
        .order_by(ordering, "resource_id")
    )
    meta, page = _paginate(request, rows)
    return Response({**meta, "results": list(page)})


@private_no_store
@api_view(["GET"])
@permission_classes([CanViewReports])
def audit_logs(request):
    params = _params(request, ("actor_id", "action_type", "ordering", *PAGE_PARAMS))
    _, _, period = _period(params)
    ordering = _ordering(params, "-created_at", ("created_at",))
    rows = AuditLog.objects.filter(**period)
    actor = _positive(params, "actor_id")
    if actor:
        rows = rows.filter(actor_id=actor)
    action = params.get("action_type")
    if action is not None:
        if not 0 < len(action) <= 50 or "\x00" in action:
            _fail("action_type", "نوع عملیات نامعتبر است.")
        rows = rows.filter(action_type=action)
    rows = rows.order_by(ordering, "-pk" if ordering.startswith("-") else "pk").values(
        "id", "actor_id", "actor_username", "action_type", "target_entity",
        "target_id", "previous_version", "result", "created_at",
    )
    meta, page = _paginate(request, rows)
    return Response({**meta, "results": list(page)})
