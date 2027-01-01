
import uuid

from django.db import DatabaseError, transaction
from django.http import Http404
from django.urls import reverse

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import DigitalResource, ExtractedContent
from .views import CanManageResources


ERROR_MESSAGES = {
    "no_text": "متنی از فایل قابل استخراج نیست.",
    "ocr_unavailable": "مدل یا ابزار تشخیص متن در دسترس نیست. پس از نصب، دوباره تلاش کنید.",
    "unreadable_file": "فایل قابل خواندن نیست یا ساختار معتبری ندارد.",
    "extraction_failed": "استخراج متن با خطا مواجه شد.",
    "indexing_failed": "ثبت متن استخراج‌شده در شاخص جست‌وجو ناموفق بود.",
    "storage_unavailable": "فایل در فضای ذخیره‌سازی در دسترس نیست.",
}


def private_no_store(response):
    response["Cache-Control"] = "private, no-store"
    return response


def can_retry_extraction(resource, extracted):
    if extracted is None:
        return False

    if extracted.status != ExtractedContent.Status.FAILED:
        return False

    if resource.status == DigitalResource.Status.ARCHIVED:
        return False

    if not resource.file_path or not resource.file_path.name:
        return False

    if not resource.file_hash:
        return False

    if extracted.file_hash != resource.file_hash:
        return False

    try:
        return resource.file_path.storage.exists(
            resource.file_path.name
        )
    except (OSError, ValueError):
        return False


def processing_payload(resource, extracted):
    if not resource.file_path or not resource.file_hash or extracted is None or extracted.file_hash != resource.file_hash:
        return None

    failed = extracted.status == ExtractedContent.Status.FAILED

    return {
        "status": extracted.status,
        "attempt_id": str(extracted.attempt_id),
        "updated_at": extracted.updated_at,
        "indexed_at": extracted.indexed_at,
        "error_code": extracted.error_code if failed else None,
        "error_message": (
            ERROR_MESSAGES.get(
                extracted.error_code,
                "پردازش فایل ناموفق بود.",
            )
            if failed
            else None
        ),
        "can_retry": can_retry_extraction(resource, extracted),
    }


def conflict_response(code, detail):
    return Response(
        {
            "detail": detail,
            "code": code,
        },
        status=status.HTTP_409_CONFLICT,
    )


class PrivateNoStoreAPIView(APIView):
    permission_classes = [CanManageResources]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(
            request,
            response,
            *args,
            **kwargs,
        )
        return private_no_store(response)


class ResourceProcessingStatusView(PrivateNoStoreAPIView):
    def get(self, request, pk):
        try:
            resource = DigitalResource.objects.get(pk=pk)
        except DigitalResource.DoesNotExist:
            raise Http404("Resource not found.")

        extracted = (
            ExtractedContent.objects
            .filter(resource=resource)
            .defer("content", "search_text")
            .first()
        )

        return Response({
            "resource_id": resource.pk,
            "resource_status": resource.status,
            "processing": processing_payload(resource, extracted),
        })


class RetryResourceProcessingView(PrivateNoStoreAPIView):
    def post(self, request, pk):
        if not isinstance(request.data, dict):
            return Response({"errors": {"non_field_errors": ["یک شیء JSON ارسال کنید."]}}, status=400)
        extra = set(request.data) - {"attempt_id"}
        if extra:
            return Response({"errors": {key: ["فیلد غیرمجاز است."] for key in extra}}, status=400)
        supplied_attempt_id = request.data.get("attempt_id")

        if not supplied_attempt_id:
            return Response(
                {
                    "detail": "شناسه تلاش قبلی الزامی است.",
                    "code": "attempt_id_required",
                    "errors": {"attempt_id": ["شناسه تلاش قبلی الزامی است."]},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            supplied_attempt_id = uuid.UUID(str(supplied_attempt_id))
        except (TypeError, ValueError, AttributeError):
            return Response(
                {
                    "detail": "شناسه تلاش معتبر نیست.",
                    "code": "invalid_attempt_id",
                    "errors": {"attempt_id": ["شناسه تلاش معتبر نیست."]},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            return self.enqueue(pk, supplied_attempt_id)
        except DatabaseError:
            return Response(
                {"code": "processing_unavailable", "detail": "ثبت پردازش ممکن نشد. وضعیت را دوباره بررسی کنید."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

    def enqueue(self, pk, supplied_attempt_id):
        with transaction.atomic():
            try:
                resource = (
                    DigitalResource.objects
                    .select_for_update()
                    .get(pk=pk)
                )
            except DigitalResource.DoesNotExist:
                raise Http404("Resource not found.")

            if resource.status == DigitalResource.Status.ARCHIVED:
                return conflict_response(
                    "resource_archived",
                    "منبع بایگانی شده و امکان پردازش مجدد ندارد.",
                )

            if not resource.file_path or not resource.file_path.name:
                return conflict_response(
                    "file_missing",
                    "فایل معتبری برای پردازش وجود ندارد.",
                )

            try:
                file_exists = resource.file_path.storage.exists(
                    resource.file_path.name
                )
            except (OSError, ValueError):
                file_exists = False

            if not file_exists:
                return conflict_response(
                    "file_missing",
                    "فایل منبع در فضای ذخیره‌سازی وجود ندارد.",
                )

            try:
                extracted = (
                    ExtractedContent.objects
                    .select_for_update()
                    .get(resource=resource)
                )
            except ExtractedContent.DoesNotExist:
                return conflict_response(
                    "stale_attempt",
                    "تلاش پردازش موردنظر دیگر وجود ندارد.",
                )

            if extracted.attempt_id != supplied_attempt_id or extracted.file_hash != resource.file_hash:
                return conflict_response(
                    "stale_attempt",
                    "این تلاش قدیمی است. وضعیت فعلی پردازش را دوباره بررسی کنید.",
                )

            if extracted.status != ExtractedContent.Status.FAILED:
                return conflict_response(
                    "not_retryable",
                    "فقط پردازش‌های ناموفق امکان تلاش مجدد دارند.",
                )

            extracted.attempt_id = uuid.uuid4()
            extracted.status = ExtractedContent.Status.PENDING
            extracted.content = ""
            extracted.indexed_at = None
            extracted.error_code = ""
            extracted.heartbeat_at = None
            extracted.automatic_attempts = 0

            extracted.save(
                update_fields=[
                    "attempt_id",
                    "status",
                    "content",
                    "indexed_at",
                    "error_code",
                    "heartbeat_at",
                    "automatic_attempts",
                    "updated_at",
                ]
            )

            new_payload = processing_payload(resource, extracted)

        response = Response(
            {
                "resource_id": resource.pk,
                "resource_status": resource.status,
                "processing": new_payload,
            },
            status=status.HTTP_202_ACCEPTED,
        )

        response["Location"] = reverse(
            "resource-processing-status",
            args=[resource.pk],
        )

        return response


resource_processing_status = ResourceProcessingStatusView.as_view()
retry_resource_processing = RetryResourceProcessingView.as_view()
