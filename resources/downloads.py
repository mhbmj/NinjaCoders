import uuid
from urllib.parse import urlencode

from django.core import signing
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils.cache import add_never_cache_headers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from access.services import DOWNLOAD, VIEW_METADATA, can_access, check_access
from audit.models import ResourceActivityLog, record_activity_safely
from .models import DigitalResource

TOKEN_SALT = "resources.private-download.v1"
LIFETIME = 60


def download_access(user, resource):
    if resource.status != DigitalResource.Status.PUBLISHED or not resource.file_path:
        return {"allowed": False, "reason": "resource_unavailable"}
    decision = check_access(user, resource, DOWNLOAD)
    return {"allowed": decision.allowed, "reason": decision.reason}


def require_download(user, resource):
    if not download_access(user, resource)["allowed"]:
        raise PermissionDenied("مجوز دانلود این منبع را ندارید.")


def _read_payload(payload, token):
    """ساختار جدید چهار مقدار دارد؛ لینک‌های قبلی سه مقدار (بدون شناسه‌ی رویداد)."""
    if not isinstance(payload, list) or len(payload) not in (3, 4):
        raise ValueError("unexpected token structure")
    if not all(type(value) is int for value in payload[:3]):
        raise ValueError("unexpected token values")
    if len(payload) == 3:
        event_id = uuid.uuid5(uuid.NAMESPACE_URL, f"download:{token}")
    elif isinstance(payload[3], str):
        event_id = uuid.UUID(payload[3])
    else:
        raise ValueError("unexpected event id")
    return (*payload[:3], event_id)


def _record_after_sending(chunks, size, user, resource, event_id):
    sent = 0
    for chunk in chunks:
        yield chunk
        sent += len(chunk)
    # فقط وقتی به این‌جا می‌رسیم که ارسال قطع نشده باشد.
    if sent == size:
        record_activity_safely(user, resource, ResourceActivityLog.Type.DOWNLOAD, event_id)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def issue_download_link(request, pk):
    resource = get_object_or_404(DigitalResource, pk=pk, status=DigitalResource.Status.PUBLISHED)
    if not download_access(request.user, resource)["allowed"]:
        if not can_access(request.user, resource, VIEW_METADATA):
            return Response({"detail": "منبع پیدا نشد.", "code": "not_found"}, status=404)
        if not resource.file_path:
            return Response({"detail": "فایل پیدا نشد.", "code": "not_found"}, status=404)
        raise PermissionDenied("مجوز دانلود این منبع را ندارید.")
    token = signing.dumps(
        [request.user.pk, resource.pk, resource.version, str(uuid.uuid4())], salt=TOKEN_SALT
    )
    url = reverse("private-file-download") + "?" + urlencode({"token": token})
    response = Response({"download_url": url, "expires_in": LIFETIME})
    add_never_cache_headers(response)
    return response


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def download_file(request):
    try:
        token = request.query_params.get("token", "")
        payload = signing.loads(token, salt=TOKEN_SALT, max_age=LIFETIME)
    except signing.SignatureExpired:
        return Response({"detail": "لینک دانلود منقضی شده است.", "code": "link_expired"}, status=410)
    except signing.BadSignature:
        return Response({"detail": "لینک دانلود معتبر نیست.", "code": "invalid_token"}, status=400)

    try:
        user_id, resource_id, version, event_id = _read_payload(payload, token)
    except ValueError:
        return Response({"detail": "لینک دانلود معتبر نیست.", "code": "invalid_token"}, status=400)

    if user_id != request.user.pk:
        raise PermissionDenied("این لینک برای حساب دیگری صادر شده است.")
    resource = get_object_or_404(DigitalResource, pk=resource_id)
    require_download(request.user, resource)
    if resource.version != version:
        return Response({"detail": "منبع تغییر کرده است.", "code": "stale_link"}, status=410)
    try:
        stream = resource.file_path.open("rb")
    except FileNotFoundError:
        return Response({"detail": "فایل پیدا نشد.", "code": "not_found"}, status=404)
    extension = resource.file_type if resource.file_type in ("pdf", "epub") else "bin"
    response = FileResponse(stream, as_attachment=True, filename=f"book-{resource.pk}.{extension}",
                            content_type="application/octet-stream")
    response.streaming_content = _record_after_sending(
        response.streaming_content, stream.size, request.user, resource, event_id
    )
    add_never_cache_headers(response)
    return response
