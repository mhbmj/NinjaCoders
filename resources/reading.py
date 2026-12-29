import re
import uuid

from django.core import signing
from django.http import HttpResponse
from django.urls import reverse
from django.utils.cache import add_never_cache_headers, patch_vary_headers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ParseError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from access.services import ONLINE_READ, VIEW_METADATA, can_access, check_access, has_custom_permission
from .models import DigitalResource

TICKET_SALT = "resources.online-read.v1"
TICKET_LIFETIME = 3600
MAX_RANGE_BYTES = 262144
CONTENT_TYPES = {"pdf": "application/pdf", "epub": "application/epub+zip"}
RANGE_PATTERN = re.compile(r"bytes=([0-9]{1,18})-([0-9]{1,18})")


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
        return _denied(request.user, resource, decision["reason"])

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
            "content_url": reverse("resource-read-content", args=[resource.pk]),
            "read_ticket": ticket,
            "expires_in": TICKET_LIFETIME,
            "max_range_bytes": MAX_RANGE_BYTES,
        }
    )


def _denied(user, resource, reason):
    if reason == "resource_unavailable" or not can_access(user, resource, VIEW_METADATA):
        return _error("not_found", "منبع پیدا نشد.", 404)
    if reason == "subscription_required":
        return _error("subscription_required", "برای مطالعه‌ی این منبع اشتراک یا مجوز لازم است.", 403)
    return _error("permission_required", "برای مطالعه‌ی این منبع مجوز اختصاصی لازم است.", 403)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def read_content(request, pk):
    ticket = request.headers.get("X-Read-Ticket")
    if not ticket:
        return _error("invalid_read_ticket", "بلیت مطالعه ارسال نشده است.", 400)
    try:
        claims = signing.loads(ticket, salt=TICKET_SALT, max_age=TICKET_LIFETIME)
    except signing.SignatureExpired:
        return _error("read_ticket_expired", "بلیت مطالعه منقضی شده است.", 410)
    except signing.BadSignature:
        return _error("invalid_read_ticket", "بلیت مطالعه معتبر نیست.", 400)
    if claims["user"] != request.user.pk or claims["resource"] != pk:
        return _error("permission_denied", "این بلیت برای این درخواست صادر نشده است.", 403)

    # مجوز در هر قطعه دوباره بررسی می‌شود.
    resource = DigitalResource.objects.filter(pk=pk).first()
    if resource is None:
        return _error("not_found", "منبع پیدا نشد.", 404)
    decision = read_access(request.user, resource)
    if not decision["allowed"]:
        return _denied(request.user, resource, decision["reason"])
    if claims["version"] != resource.version:
        return _error("stale_link", "منبع تغییر کرده است.", 410)

    try:
        size = resource.file_path.size
    except OSError:
        return _error("not_found", "فایل پیدا نشد.", 404)
    if size <= 0 or resource.file_type not in CONTENT_TYPES:
        return _error("unreadable_file", "این فایل قابل خواندن نیست.", 422)

    header = request.headers.get("Range")
    if not header:
        return _error("range_required", "هدر Range لازم است.", 400)
    match = RANGE_PATTERN.fullmatch(header)
    if not match:
        return _error("invalid_range", "بازه‌ی درخواستی معتبر نیست.", 400)
    start, end = int(match[1]), int(match[2])
    if end < start:
        return _error("invalid_range", "بازه‌ی درخواستی معتبر نیست.", 400)
    if start >= size:
        response = _error("range_not_satisfiable", "بازه خارج از فایل است.", 416)
        response["Content-Range"] = f"bytes */{size}"
        return response
    end = min(end, size - 1)
    length = end - start + 1
    if length > MAX_RANGE_BYTES:
        return _error("range_too_large", "بازه بزرگ‌تر از حد مجاز است.", 400)

    # فقط همین بازه از دیسک خوانده می‌شود، نه کل فایل.
    try:
        with resource.file_path.storage.open(resource.file_path.name, "rb") as stream:
            stream.seek(start)
            data = stream.read(length)
    except FileNotFoundError:
        return _error("not_found", "فایل پیدا نشد.", 404)
    except OSError:
        return _error("storage_unavailable", "خواندن فایل ممکن نشد.", 503)
    if len(data) != length:
        return _error("storage_unavailable", "خواندن فایل ممکن نشد.", 503)

    response = HttpResponse(data, status=206, content_type=CONTENT_TYPES[resource.file_type])
    response["Content-Disposition"] = "inline"
    response["Accept-Ranges"] = "bytes"
    response["Content-Range"] = f"bytes {start}-{end}/{size}"
    response["Content-Length"] = str(length)
    response["X-Content-Type-Options"] = "nosniff"
    add_never_cache_headers(response)
    patch_vary_headers(response, ("Authorization", "X-Read-Ticket"))
    return response
