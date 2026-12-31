import json
import re
import uuid
from functools import wraps

from django.core import signing
from django.http import HttpResponse
from django.urls import reverse
from django.utils.cache import patch_vary_headers
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from access.services import ONLINE_READ, VIEW_METADATA, can_access, check_access
from audit.models import ResourceActivityLog, record_activity_safely
from .models import DigitalResource

TICKET_SALT = "resources.online-read.v1"
TICKET_LIFETIME = 3600
MAX_RANGE_BYTES = 262144
CONTENT_TYPES = {"pdf": "application/pdf", "epub": "application/epub+zip"}
RANGE_PATTERN = re.compile(r"bytes=([0-9]{1,18})-([0-9]{1,18})")


class ReadStartThrottle(UserRateThrottle):
    scope = "read_start"
    rate = "30/min"


class ReadContentThrottle(UserRateThrottle):
    # خوانشگر برای هر کتاب قطعه‌های زیادی می‌گیرد، پس سقف بالاتر است.
    scope = "read_content"
    rate = "1200/min"


def _file_size(resource):
    # FileNotFoundError یعنی فایل نیست؛ OSErrorهای دیگر یعنی اختلال ذخیره‌سازی.
    try:
        return resource.file_path.storage.size(resource.file_path.name)
    except ValueError as error:
        raise FileNotFoundError from error


def _is_readable_state(resource):
    return resource.status == DigitalResource.Status.PUBLISHED and bool(resource.file_path)


def _permission(user, resource):
    decision = check_access(user, resource, ONLINE_READ)
    return {"allowed": decision.allowed, "reason": decision.reason}


def read_access(user, resource):
    """تصمیم مطالعه‌ی آنلاین برای جزئیات منبع؛ مستقل از دانلود."""
    unavailable = {"allowed": False, "reason": "resource_unavailable"}
    if not _is_readable_state(resource):
        return unavailable
    decision = _permission(user, resource)
    if decision["allowed"]:
        try:
            _file_size(resource)
        except OSError:
            return unavailable
    return decision


def private_no_store(view):
    # بیرون از api_view، تا خطاهای 401 و 403 و 405 هم هدر را بگیرند.
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        response = view(request, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response

    return wrapper


def _respond(data, status=200):
    return Response(data, status=status)


def _error(code, detail, status):
    return _respond({"detail": detail, "code": code}, status)


def _authorize(user, resource, version=None):
    """(size, None) یا (None, پاسخ خطا)"""
    if not _is_readable_state(resource):
        return None, _error("not_found", "منبع پیدا نشد.", 404)
    decision = _permission(user, resource)
    if not decision["allowed"]:
        return None, _denied(user, resource, decision["reason"])
    if version is not None and version != resource.version:
        return None, _error("stale_link", "منبع تغییر کرده است.", 410)
    try:
        size = _file_size(resource)
    except FileNotFoundError:
        return None, _error("not_found", "فایل پیدا نشد.", 404)
    except OSError:
        return None, _error("storage_unavailable", "خواندن فایل ممکن نشد.", 503)
    if size <= 0 or resource.file_type not in CONTENT_TYPES:
        return None, _error("unreadable_file", "این فایل قابل خواندن نیست.", 422)
    return size, None


def _is_empty_body(raw):
    if not raw.strip():
        return True
    try:
        return json.loads(raw) == {}
    except (ValueError, RecursionError):
        return False


@private_no_store
@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([ReadStartThrottle])
def start_reading(request, pk):
    if not _is_empty_body(request.body):
        return _error("invalid_request", "بدنه‌ی درخواست باید خالی یا {} باشد.", 400)

    resource = DigitalResource.objects.filter(pk=pk).first()
    if resource is None:
        return _error("not_found", "منبع پیدا نشد.", 404)
    size, error = _authorize(request.user, resource)
    if error:
        return error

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


@private_no_store
@api_view(["GET"])
@permission_classes([IsAuthenticated])
@throttle_classes([ReadContentThrottle])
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
    size, error = _authorize(request.user, resource, claims["version"])
    if error:
        return error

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

    # قطعه‌های بعدی همان نوبت، event_id یکسان دارند و دوباره شمرده نمی‌شوند.
    record_activity_safely(
        request.user, resource, ResourceActivityLog.Type.READ_START,
        uuid.uuid5(uuid.NAMESPACE_URL, f"read:{claims['session']}"),
    )

    response = HttpResponse(data, status=206, content_type=CONTENT_TYPES[resource.file_type])
    response["Content-Disposition"] = "inline"
    response["Accept-Ranges"] = "bytes"
    response["Content-Range"] = f"bytes {start}-{end}/{size}"
    response["Content-Length"] = str(length)
    response["X-Content-Type-Options"] = "nosniff"
    patch_vary_headers(response, ("Authorization", "X-Read-Ticket"))
    return response
