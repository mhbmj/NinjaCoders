import uuid

from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle

from access.services import VIEW_METADATA, can_access
from audit.models import ResourceActivityLog, record_activity
from .models import DigitalResource
from .reading import _is_empty_body, private_no_store


class ResourceViewThrottle(SimpleRateThrottle):
    scope = "resource_view"
    rate = "60/min"

    def get_cache_key(self, request, view):
        ident = request.user.pk if request.user.is_authenticated else self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


def _invalid(field, message):
    return Response({"code": "validation_error", "errors": {field: [message]}}, status=400)


@private_no_store
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([ResourceViewThrottle])
def record_view(request, pk):
    try:
        key = uuid.UUID(request.headers.get("Idempotency-Key", ""))
    except ValueError:
        return _invalid("idempotency_key", "هدر Idempotency-Key باید یک UUID باشد.")
    if not _is_empty_body(request.body):
        return _invalid("body", "بدنه‌ی درخواست باید خالی یا {} باشد.")

    resource = DigitalResource.objects.filter(pk=pk, status=DigitalResource.Status.PUBLISHED).first()
    if resource is None or not can_access(request.user, resource, VIEW_METADATA):
        return Response({"detail": "منبع پیدا نشد.", "code": "not_found"}, status=404)

    viewer = request.user.pk if request.user.is_authenticated else "guest"
    event_id = uuid.uuid5(uuid.NAMESPACE_URL, f"view:{pk}:{viewer}:{key}")
    record_activity(request.user, resource, ResourceActivityLog.Type.VIEW_PAGE, event_id)
    return Response(status=204)
