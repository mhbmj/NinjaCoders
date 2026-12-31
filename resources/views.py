
import mimetypes
from pathlib import Path

from django.contrib.auth import get_user_model
from django.db import transaction
from django.http import FileResponse, Http404
from django.urls import reverse
from django.utils.cache import add_never_cache_headers

from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response

from audit.models import record_action
from access.services import (
    PREVIEW,
    VIEW_METADATA,
    accessible_resources,
    can_access,
)

from .downloads import download_access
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


class ResourceListCreateView(generics.ListCreateAPIView):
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

        include_values = params.getlist("include_processing")
        status_values = params.getlist("processing_status")

        if len(include_values) > 1:
            raise ValidationError({
                "include_processing": [
                    "This parameter must be provided only once."
                ]
            })

        if len(status_values) > 1:
            raise ValidationError({
                "processing_status": [
                    "This parameter must be provided only once."
                ]
            })

        include_processing = False

        if include_values:
            value = include_values[0].lower()

            if value not in ("true", "false"):
                raise ValidationError({
                    "include_processing": [
                        "Value must be true or false."
                    ]
                })

            include_processing = value == "true"

        processing_status = None

        if status_values:
            processing_status = status_values[0].lower()

            if processing_status not in ExtractedContent.Status.values:
                raise ValidationError({
                    "processing_status": [
                        "Invalid processing status."
                    ]
                })

            if not include_processing:
                raise ValidationError({
                    "processing_status": [
                        "This parameter requires include_processing=true."
                    ]
                })

        return include_processing, processing_status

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
            queryset,
            self.request.query_params,
            manager=can_manage_resources(self.request.user),
            user=self.request.user,
        )

        include_processing, processing_status = (
            self.get_processing_options()
        )

        if processing_status:
            queryset = queryset.filter(
                extracted_content__status=processing_status
            )

        return queryset

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)

        include_processing, _ = self.get_processing_options()

        if not include_processing:
            return response

        if isinstance(response.data, dict):
            resources_data = response.data.get("results", [])
        else:
            resources_data = response.data

        resource_ids = [
            item["id"]
            for item in resources_data
            if "id" in item
        ]

        if not resource_ids:
            return response

        resources = DigitalResource.objects.filter(
            pk__in=resource_ids
        ).in_bulk()

        extracted_contents = ExtractedContent.objects.filter(
            resource_id__in=resource_ids
        ).in_bulk(field_name="resource_id")

        # Import here to avoid a circular import.
        from .processing_views import processing_payload

        for item in resources_data:
            resource_id = item.get("id")

            resource = resources.get(resource_id)

            if resource is None:
                item["processing"] = None
                continue

            extracted = extracted_contents.get(resource_id)

            item["processing"] = processing_payload(
                resource,
                extracted,
            )

        return response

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


class DraftCreateView(generics.CreateAPIView):
    """Create an incomplete resource in draft status."""

    serializer_class = ResourceSerializer
    permission_classes = [CanManageResources]

    def perform_create(self, serializer):
        serializer.save(status=DigitalResource.Status.DRAFT)


class ResourceDetailView(generics.RetrieveUpdateDestroyAPIView):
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

        return get_accessible_resource_queryset(
            self.request.user,
            queryset,
        )

    def retrieve(self, request, *args, **kwargs):
        resource = self.get_object()
        data = self.get_serializer(resource).data

        decision = download_access(request.user, resource)
        data["access"] = {"download": decision}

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

                if instance.status == DigitalResource.Status.ARCHIVED:
                    return Response(
                        {
                            "detail": "Archived resources cannot be edited.",
                            "code": "resource_archived",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                previous_policy = instance.access_policy

                serializer = self.get_serializer(
                    instance,
                    data=request.data,
                    partial=partial,
                )

                serializer.is_valid(raise_exception=True)

                try:
                    self.perform_update(serializer)

                except ValidationError as exc:
                    if (
                        isinstance(exc.detail, dict)
                        and str(exc.detail.get("code")) == "version_conflict"
                    ):
                        return Response(
                            exc.detail,
                            status=status.HTTP_409_CONFLICT,
                        )

                    raise

                updated_resource = serializer.instance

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

            if instance.status == DigitalResource.Status.ARCHIVED:
                return Response(
                    {
                        "detail": "Resource is already archived.",
                        "code": "resource_already_archived",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            expected_version = request.data.get("version")

            if expected_version is not None:
                try:
                    expected_version = int(expected_version)
                except (TypeError, ValueError):
                    return Response(
                        {
                            "detail": "Version must be a positive integer.",
                            "code": "invalid_version",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if expected_version < 1:
                    return Response(
                        {
                            "detail": "Version must be a positive integer.",
                            "code": "invalid_version",
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if expected_version != instance.version:
                    return Response(
                        {
                            "detail": (
                                "The resource has changed. "
                                "Refresh and retry."
                            ),
                            "code": "version_conflict",
                            "current_version": instance.version,
                        },
                        status=status.HTTP_409_CONFLICT,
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

        expected_version = request.data.get("version")

        if expected_version is not None:
            try:
                expected_version = int(expected_version)
            except (TypeError, ValueError):
                return Response(
                    {
                        "detail": "Version must be a positive integer.",
                        "code": "invalid_version",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if expected_version < 1:
                return Response(
                    {
                        "detail": "Version must be a positive integer.",
                        "code": "invalid_version",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if expected_version != resource.version:
                return Response(
                    {
                        "detail": (
                            "The resource has changed. "
                            "Refresh and retry."
                        ),
                        "code": "version_conflict",
                        "current_version": resource.version,
                    },
                    status=status.HTTP_409_CONFLICT,
                )

        errors = {}

        if not resource.title or not resource.title.strip():
            errors["title"] = ["Title is required."]

        if resource.category_id is None:
            errors["category"] = ["Category is required."]

        if not resource.language or not resource.language.strip():
            errors["language"] = ["Language is required."]

        if resource.access_policy == "inherit" and not resource.collections.exists():
            errors["collections"] = [
                "برای ارث‌بری دسترسی، حداقل یک مجموعه انتخاب کنید."
            ]

        if not resource.access_policy:
            errors["access_policy"] = ["Access policy is required."]

        if not resource.file_path or not resource.file_path.name:
            errors["file_path"] = ["A resource file is required."]
        else:
            try:
                if not resource.file_path.storage.exists(resource.file_path.name):
                    errors["file_path"] = [
                        "The resource file does not exist in storage."
                    ]
            except (OSError, ValueError):
                errors["file_path"] = [
                    "The resource file could not be accessed."
                ]

        if not resource.file_type:
            errors["file_type"] = ["File type is required."]

        if resource.file_size is None:
            errors["file_size"] = ["File size is required."]

        if not resource.file_hash:
            errors["file_hash"] = ["File hash is required."]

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
