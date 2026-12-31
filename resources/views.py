
import logging
import mimetypes
from pathlib import Path

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Exists, F, OuterRef, Q, Value
from django.db.models.deletion import ProtectedError
from django.http import FileResponse, Http404
from django.urls import reverse
from django.utils.cache import add_never_cache_headers

from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response

from accounts.models import Favorite
from accounts.permissions import IsAdminUser
from audit.models import AuditLog, record_action
from access.services import (
    PREVIEW,
    VIEW_METADATA,
    accessible_resources,
    can_access,
)

from .downloads import download_access
from .reading import read_access
from .catalog import filter_catalog
from .models import DigitalResource, ExtractedContent, Category, Author, Publisher
from .serializers import (
    ResourceSerializer,
    CategoryListSerializer,
    AuthorListSerializer,
    PublisherListSerializer,
)


User = get_user_model()


def can_manage_resources(user):
    return (
        user.is_authenticated
        and user.is_active
        and getattr(user, "account_status", "active") == "active"
        and (
            user.is_superuser
            or getattr(user, "role", None)
            in [
                User.Role.ADMIN,
                User.Role.LIBRARIAN,
            ]
        )
    )


def can_access_resource_cover(user, resource):
    return can_access(user, resource, PREVIEW)


class CanManageResources(BasePermission):
    def has_permission(self, request, view):
        return can_manage_resources(request.user)


class ResourcePagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


def get_accessible_resource_queryset(user, queryset=None):
    if queryset is None:
        queryset = DigitalResource.objects.all()

    return accessible_resources(
        user,
        queryset,
        VIEW_METADATA,
    )


def with_favorite_status(queryset, user):
    saved = Exists(Favorite.objects.filter(user=user, resource_id=OuterRef("pk"))) if user.is_authenticated else Value(False)
    return queryset.annotate(is_favorite=saved)


class ResourceWriteErrorsMixin:
    """Normalize field errors from validation, storage and duplicate checks."""
    def handle_exception(self, exc):
        response = super().handle_exception(exc)
        if (self.request.method in {"POST", "PUT", "PATCH"}
                and isinstance(exc, ValidationError) and isinstance(response.data, dict)
                and "errors" not in response.data and "detail" not in response.data):
            response.data = {
                "code": "validation_error",
                "detail": "ورودی نامعتبر است.",
                "errors": response.data,
            }
        return response


class ResourceListCreateView(ResourceWriteErrorsMixin, generics.ListCreateAPIView):
    serializer_class = ResourceSerializer
    pagination_class = ResourcePagination

    def has_processing_parameters(self):
        params = self.request.query_params
        return (
            "include_processing" in params
            or "processing_status" in params
        )

    def get_permissions(self):
        if (
            self.request.method == "POST"
            or self.has_processing_parameters()
        ):
            return [CanManageResources()]

        return [AllowAny()]

    def get_processing_options(self):
        params = self.request.query_params
        include = params.getlist("include_processing")
        stages = params.getlist("processing_status")
        errors = {}
        if include and include != ["true"]:
            errors["include_processing"] = ["فقط یک مقدار true مجاز است."]
        if stages and (len(stages) != 1 or stages[0] not in ExtractedContent.Status.values):
            errors["processing_status"] = ["یک وضعیت پردازش معتبر انتخاب کنید."]
        if errors:
            raise ValidationError({"errors": errors})
        return bool(include or stages), stages[0] if stages else None

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(
            request,
            response,
            *args,
            **kwargs,
        )

        if self.has_processing_parameters():
            response["Cache-Control"] = "private, no-store"

        return response

    def get_queryset(self):
        queryset = (
            DigitalResource.objects
            .select_related(
                "category",
                "publisher",
                "created_by",
            )
            .prefetch_related(
                "authors",
                "translators",
                "collections",
                "tags",
            )
        )

        queryset = get_accessible_resource_queryset(
            self.request.user,
            queryset,
        )

        queryset = filter_catalog(
            with_favorite_status(queryset, self.request.user),
            self.request.query_params,
            manager=can_manage_resources(self.request.user),
            user=self.request.user,
        )

        include_processing, processing_status = self.get_processing_options()
        if include_processing:
            queryset = queryset.select_related("extracted_content").defer("extracted_content__content", "extracted_content__search_text")
        if processing_status:
            queryset = queryset.filter(
                extracted_content__status=processing_status,
                extracted_content__file_hash=F("file_hash"),
                file_path__gt="",
                file_hash__gt="",
            )

        return queryset

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        add_never_cache_headers(response)

        return response

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["include_processing"] = self.request.method == "GET" and self.has_processing_parameters()
        return context

    def perform_create(self, serializer):
        try:
            with transaction.atomic():
                resource = serializer.save()

                if resource.status == DigitalResource.Status.PUBLISHED:
                    record_action(
                        self.request.user,
                        "resource.published",
                        resource,
                    )

        except Exception:
            serializer.cleanup_uploaded_files()
            raise


class DraftCreateView(ResourceWriteErrorsMixin, generics.CreateAPIView):
    """Create an incomplete resource in draft status."""

    serializer_class = ResourceSerializer
    permission_classes = [CanManageResources]

    def perform_create(self, serializer):
        serializer.save(status=DigitalResource.Status.DRAFT)


def resource_version_error(data, resource):
    """Compare with the locked row before checking state or writing files."""
    version = data.get("version") if isinstance(data, dict) else None
    if hasattr(data, "getlist"):
        # Multipart fields arrive as text. Never accept duplicate or fractional values.
        if (len(data.getlist("version")) == 1 and isinstance(version, str)
                and len(version) <= 10 and version.isascii() and version.isdecimal()):
            version = int(version)
        else:
            version = None

    if type(version) is not int or not 1 <= version <= 2147483647:
        message = "Version must be a positive integer."
        return Response(
            {"detail": message, "code": "invalid_version", "errors": {"version": [message]}},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if version != resource.version:
        return Response(
            {
                "detail": "The resource has changed. Refresh and retry.",
                "code": "version_conflict",
                "current_version": resource.version,
            },
            status=status.HTTP_409_CONFLICT,
        )
    return None


class ResourceDetailView(ResourceWriteErrorsMixin, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ResourceSerializer
    lookup_field = "pk"

    def get_permissions(self):
        if self.request.method in ["PUT", "PATCH", "DELETE"]:
            return [CanManageResources()]

        return [AllowAny()]

    def get_queryset(self):
        queryset = (
            DigitalResource.objects
            .select_related(
                "category",
                "publisher",
                "created_by",
            )
            .prefetch_related(
                "authors",
                "translators",
                "collections",
                "tags",
            )
        )

        visible = get_accessible_resource_queryset(self.request.user, queryset)
        return with_favorite_status(visible, self.request.user) if self.request.method == "GET" else visible

    def retrieve(self, request, *args, **kwargs):
        resource = self.get_object()
        data = self.get_serializer(resource).data

        decision = download_access(request.user, resource)
        reading = read_access(request.user, resource)
        data["access"] = {"online_read": reading, "download": decision}
        if reading["allowed"]:
            data["online_read_url"] = reverse("resource-read", args=[resource.pk])

        if decision["allowed"]:
            data["download_link_url"] = reverse(
                "resource-download-link",
                args=[resource.pk],
            )

        response = Response(data)
        add_never_cache_headers(response)
        return response

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        serializer = None

        try:
            with transaction.atomic():
                try:
                    instance = (
                        DigitalResource.objects
                        .select_for_update()
                        .get(pk=self.kwargs["pk"])
                    )
                except DigitalResource.DoesNotExist:
                    raise Http404("Resource not found.")

                if not get_accessible_resource_queryset(
                    request.user,
                    DigitalResource.objects.filter(pk=instance.pk),
                ).exists():
                    raise Http404("Resource not found.")

                version_error = resource_version_error(request.data, instance)
                if version_error is not None:
                    return version_error

                if instance.status == DigitalResource.Status.ARCHIVED:
                    return Response(
                        {
                            "detail": "Archived resources cannot be edited.",
                            "code": "resource_archived",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                previous_policy = instance.access_policy
                previous_file = instance.file_path.name
                previous_version = instance.version

                serializer = self.get_serializer(
                    instance,
                    data=request.data,
                    partial=partial,
                )

                serializer.is_valid(raise_exception=True)

                self.perform_update(serializer)

                updated_resource = serializer.instance

                if previous_file and updated_resource.file_path.name != previous_file:
                    record_action(
                        request.user, "resource.file_replaced", updated_resource,
                        previous_version=previous_version,
                    )

                if updated_resource.access_policy != previous_policy:
                    record_action(
                        request.user,
                        "resource.access_policy_changed",
                        updated_resource,
                    )

        except Exception:
            if serializer is not None:
                serializer.cleanup_uploaded_files()

            raise

        # Response serialization must stay outside the cleanup try/except.
        return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        with transaction.atomic():
            try:
                instance = (
                    DigitalResource.objects
                    .select_for_update()
                    .get(pk=self.kwargs["pk"])
                )
            except DigitalResource.DoesNotExist:
                raise Http404("Resource not found.")

            version_error = resource_version_error(request.data, instance)
            if version_error is not None:
                return version_error

            if instance.status == DigitalResource.Status.ARCHIVED:
                return Response(
                    {
                        "detail": "Resource is already archived.",
                        "code": "resource_already_archived",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            instance.status = DigitalResource.Status.ARCHIVED
            instance.version += 1

            instance.save(
                update_fields=["status", "version"]
            )

            record_action(
                request.user,
                "resource.archived",
                instance,
            )

        return Response(
            {
                "message": "Resource archived successfully.",
                "version": instance.version,
            },
            status=status.HTTP_200_OK,
        )


@api_view(["POST"])
@permission_classes([CanManageResources])
def publish_resource(request, pk):
    """Publish a draft after validating all required fields."""

    with transaction.atomic():
        try:
            resource = (
                DigitalResource.objects
                .select_for_update()
                .get(pk=pk)
            )
        except DigitalResource.DoesNotExist:
            raise Http404("Resource not found.")

        version_error = resource_version_error(request.data, resource)
        if version_error is not None:
            return version_error

        if resource.status == DigitalResource.Status.ARCHIVED:
            return Response(
                {
                    "detail": "Archived resources cannot be published.",
                    "code": "resource_archived",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if resource.status == DigitalResource.Status.PUBLISHED:
            return Response(
                {
                    "detail": "Resource is already published.",
                    "code": "resource_already_published",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        errors = ResourceSerializer.publication_errors(resource)
        if errors:
            return Response(
                {
                    "detail": "Resource cannot be published.",
                    "code": "resource_validation_failed",
                    "errors": errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        resource.status = DigitalResource.Status.PUBLISHED
        resource.version += 1

        resource.save(
            update_fields=["status", "version"]
        )

        record_action(
            request.user,
            "resource.published",
            resource,
        )

        response_data = ResourceSerializer(
            resource,
            context={"request": request},
        ).data

    return Response(
        response_data,
        status=status.HTTP_200_OK,
    )


@api_view(["DELETE"])
@permission_classes([IsAdminUser])
def permanent_delete_resource(request, pk):
    """Preserve protected history and defer filesystem changes until commit."""
    failures = []
    try:
        with transaction.atomic():
            resource = DigitalResource.objects.select_for_update().get(pk=pk)
            error = resource_version_error(request.data, resource)
            if error is not None:
                return error
            if request.data.get("confirm") is not True:
                return Response({"code": "confirmation_required", "detail": "حذف دائمی را تأیید کنید."}, status=400)

            files = [(field.storage, field.name) for field in (resource.file_path, resource.cover_image) if field]
            event = record_action(request.user, "resource.deleted", resource)
            resource.delete()

            def cleanup():
                for storage, name in files:
                    try:
                        # Keep legacy files still referenced by another record.
                        if not DigitalResource.objects.filter(Q(file_path=name) | Q(cover_image=name)).exists():
                            storage.delete(name)
                    except (OSError, ValueError):
                        failures.append(name)
                        logging.getLogger(__name__).exception("Failed to remove file %s for resource %s", name, pk)
                if failures:
                    # Audit history is append-only. Keep the original deletion event.
                    AuditLog.objects.create(
                        actor_id=event.actor_id, action_type="resource.cleanup_failed",
                        target_entity=event.target_entity, target_id=event.target_id, result="failure",
                    )

            transaction.on_commit(cleanup)
    except DigitalResource.DoesNotExist:
        raise Http404("Resource not found.")
    except ProtectedError:
        return Response({
            "code": "resource_protected",
            "detail": "این منبع سابقهٔ استفاده دارد. برای حفظ سوابق، فقط می‌توانید آن را بایگانی کنید.",
        }, status=409)

    if failures:
        return Response({
            "code": "cleanup_failed",
            "detail": "رکورد حذف شد اما پاک‌سازی فایل کامل نشد. گزارش سرور را بررسی کنید.",
        })
    return Response(status=204)


class CategoryListView(generics.ListAPIView):
    queryset = Category.objects.all().order_by("id")
    serializer_class = CategoryListSerializer
    permission_classes = [AllowAny]


class AuthorListView(generics.ListAPIView):
    serializer_class = AuthorListSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        queryset = Author.objects.all().order_by("id")

        for role in ("is_author", "is_translator"):
            if role in self.request.query_params:
                value = self.request.query_params[role].lower()

                if value not in ("true", "false"):
                    raise ValidationError({
                        "errors": {
                            role: [
                                "مقدار باید true یا false باشد."
                            ]
                        }
                    })

                queryset = queryset.filter(
                    **{role: value == "true"}
                )

        return queryset


class PublisherListView(generics.ListAPIView):
    queryset = Publisher.objects.all().order_by("id")
    serializer_class = PublisherListSerializer
    permission_classes = [AllowAny]


@api_view(["GET"])
@permission_classes([AllowAny])
def serve_resource_cover(request, path):
    """
    Serve a cover image only if the caller can preview its resource.
    Original PDF and EPUB files remain private.
    """

    if (
        not path
        or "\\" in path
        or Path(path).name != path
        or path in {".", ".."}
    ):
        raise Http404("Cover image not found.")

    storage_path = f"resource_covers/{path}"

    resource = (
        DigitalResource.objects
        .filter(cover_image=storage_path)
        .only(
            "id",
            "cover_image",
            "status",
            "access_policy",
        )
        .first()
    )

    if resource is None:
        raise Http404("Cover image not found.")

    if not can_access_resource_cover(request.user, resource):
        raise Http404("Cover image not found.")

    try:
        image_file = resource.cover_image.open("rb")
    except (FileNotFoundError, OSError, ValueError):
        raise Http404("Cover image not found.")

    content_type, _ = mimetypes.guess_type(
        resource.cover_image.name
    )

    response = FileResponse(
        image_file,
        content_type=content_type or "application/octet-stream",
    )
    add_never_cache_headers(response)
    return response
