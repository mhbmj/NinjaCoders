import uuid

from django.core import signing
from django.urls import reverse
from django.utils.cache import add_never_cache_headers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ParseError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from access.services import ONLINE_READ, VIEW_METADATA, can_access, check_access, has_custom_permission
from .models import DigitalResource

TICKET_SALT = "resources.online-read.v1"
TICKET_LIFETIME = 3600
MAX_RANGE_BYTES = 262144


def _file_exists(resource):
    if not resource.file_path:
        return False
    try:
        return resource.file_path.storage.exists(resource.file_path.name)
    except (OSError, ValueError):
        return False


def read_access(user, resource):
    """تصمیم مطالعه‌ی آنلاین؛ مستقل از دانلود."""
    if resource.status != DigitalResource.Status.PUBLISHED or not _file_exists(resource):
        return {"allowed": False, "reason": "resource_unavailable"}
    decision = check_access(user, resource, ONLINE_READ)
    # تا وقتی PlanCollection نداریم، اشتراک به‌تنهایی پوشش منبع را اثبات نمی‌کند.
    if decision.reason == "subscription":
        granted = has_custom_permission(user, resource, ONLINE_READ)
        return {"allowed": granted, "reason": "custom_permission" if granted else "subscription_required"}
    return {"allowed": decision.allowed, "reason": decision.reason}


def _respond(data, status=200):
    response = Response(data, status=status)
    add_never_cache_headers(response)
    return response


def _error(code, detail, status):
    return _respond({"detail": detail, "code": code}, status)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def start_reading(request, pk):
    try:
        body = request.data
    except ParseError:
        return _error("invalid_request", "بدنه‌ی درخواست معتبر نیست.", 400)
    if body:
        return _error("invalid_request", "بدنه‌ی درخواست باید خالی باشد.", 400)

    resource = DigitalResource.objects.filter(pk=pk).first()
    if resource is None:
        return _error("not_found", "منبع پیدا نشد.", 404)

    decision = read_access(request.user, resource)
    if not decision["allowed"]:
        if decision["reason"] == "resource_unavailable" or not can_access(request.user, resource, VIEW_METADATA):
            return _error("not_found", "منبع پیدا نشد.", 404)
        if decision["reason"] == "subscription_required":
            return _error("subscription_required", "برای مطالعه‌ی این منبع اشتراک یا مجوز لازم است.", 403)
        return _error("permission_required", "برای مطالعه‌ی این منبع مجوز اختصاصی لازم است.", 403)

    try:
        size = resource.file_path.size
    except OSError:
        return _error("not_found", "فایل پیدا نشد.", 404)
    if size <= 0 or resource.file_type not in ("pdf", "epub"):
        return _error("unreadable_file", "این فایل قابل خواندن نیست.", 422)

    ticket = signing.dumps(
        {
            "user": request.user.pk,
            "resource": resource.pk,
            "version": resource.version,
            "operation": "online_read",
            "session": uuid.uuid4().hex,
        },
        salt=TICKET_SALT,
    )
    return _respond(
        {
            "resource_id": resource.pk,
            "version": resource.version,
            "file_type": resource.file_type,
            "file_size": size,
            "content_url": reverse("resource-read", args=[resource.pk]) + "content/",
            "read_ticket": ticket,
            "expires_in": TICKET_LIFETIME,
            "max_range_bytes": MAX_RANGE_BYTES,
        }
    )
