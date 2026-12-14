
from pathlib import Path
import mimetypes

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, Http404

from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response

from .models import DigitalResource, Category, Author, Publisher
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
        and user.account_status == User.AccountStatus.ACTIVE
        and (
            user.is_superuser
            or user.role in [User.Role.ADMIN, User.Role.LIBRARIAN]
        )
    )


def can_access_members_resources(user):
    return (
        user.is_authenticated
        and user.is_active
        and user.account_status == User.AccountStatus.ACTIVE
        and user.role in [User.Role.MEMBER, User.Role.RESEARCHER]
    )


def can_access_resource_cover(user, resource):
    """
    Apply the same access policy to cover images as resource metadata.
    """

    if can_manage_resources(user):
        return True

    if resource.status != DigitalResource.Status.PUBLISHED:
        return False

    if resource.access_policy == DigitalResource.AccessPolicy.PUBLIC:
        return True

    if resource.access_policy == DigitalResource.AccessPolicy.MEMBERS:
        return can_access_members_resources(user)

    return False


class CanManageResources(BasePermission):
    def has_permission(self, request, view):
        return can_manage_resources(request.user)


class ResourcePagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class ResourceListCreateView(generics.ListCreateAPIView):
    serializer_class = ResourceSerializer
    pagination_class = ResourcePagination

    def get_permissions(self):
        if self.request.method == "POST":
            return [CanManageResources()]
        return [AllowAny()]

    def get_queryset(self):
        queryset = (
            DigitalResource.objects
            .select_related("category", "publisher", "created_by")
            .prefetch_related("authors")
        )

        if not can_manage_resources(self.request.user):
            queryset = queryset.filter(
                status=DigitalResource.Status.PUBLISHED
            )

            if can_access_members_resources(self.request.user):
                queryset = queryset.filter(
                    access_policy__in=[
                        DigitalResource.AccessPolicy.PUBLIC,
                        DigitalResource.AccessPolicy.MEMBERS,
                    ]
                )
            else:
                queryset = queryset.filter(
                    access_policy=DigitalResource.AccessPolicy.PUBLIC
                )

        search_term = self.request.query_params.get(
            "search", ""
        ).strip()

        if search_term:
            queryset = queryset.filter(
                Q(title__icontains=search_term)
                | Q(description__icontains=search_term)
                | Q(isbn__icontains=search_term)
                | Q(authors__name__icontains=search_term)
                | Q(publisher__name__icontains=search_term)
                | Q(category__name__icontains=search_term)
            ).distinct()

        return queryset.order_by("id")

    def perform_create(self, serializer):
        serializer.save()


class DraftCreateView(generics.CreateAPIView):
    """
    Create an incomplete resource in draft status.
    """

    serializer_class = ResourceSerializer
    permission_classes = [CanManageResources]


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
            .select_related("category", "publisher", "created_by")
            .prefetch_related("authors")
        )

        if not can_manage_resources(self.request.user):
            queryset = queryset.filter(
                status=DigitalResource.Status.PUBLISHED
            )

            if can_access_members_resources(self.request.user):
                queryset = queryset.filter(
                    access_policy__in=[
                        DigitalResource.AccessPolicy.PUBLIC,
                        DigitalResource.AccessPolicy.MEMBERS,
                    ]
                )
            else:
                queryset = queryset.filter(
                    access_policy=DigitalResource.AccessPolicy.PUBLIC
                )

        return queryset

    def update(self, request, *args, **kwargs):
        instance = self.get_object()

        if instance.status == DigitalResource.Status.ARCHIVED:
            return Response(
                {
                    "detail": "Archived resources cannot be edited.",
                    "code": "resource_archived",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        partial = kwargs.pop("partial", False)

        serializer = self.get_serializer(
            instance,
            data=request.data,
            partial=partial,
        )
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)

        return Response(serializer.data)

    def delete(self, request, *args, **kwargs):
        instance = self.get_object()

        if instance.status == DigitalResource.Status.ARCHIVED:
            return Response(
                {
                    "detail": "Resource is already archived.",
                    "code": "resource_already_archived",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        instance.status = DigitalResource.Status.ARCHIVED
        instance.save(update_fields=["status"])

        return Response(
            {"message": "Resource archived successfully."},
            status=status.HTTP_200_OK,
        )


@api_view(["POST"])
@permission_classes([CanManageResources])
def publish_resource(request, pk):
    """
    Publish a draft after validating all required fields.
    """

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

        errors = {}

        if not resource.title or not resource.title.strip():
            errors["title"] = ["Title is required."]

        if resource.category_id is None:
            errors["category"] = ["Category is required."]

        if not resource.language or not resource.language.strip():
            errors["language"] = ["Language is required."]

        if not resource.access_policy:
            errors["access_policy"] = [
                "Access policy is required."
            ]

        if not resource.file_path or not resource.file_path.name:
            errors["file_path"] = ["A resource file is required."]
        else:
            try:
                if not resource.file_path.storage.exists(
                    resource.file_path.name
                ):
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
        resource.save(update_fields=["status"])

    return Response(
        ResourceSerializer(
            resource,
            context={"request": request},
        ).data,
        status=status.HTTP_200_OK,
    )


class CategoryListView(generics.ListAPIView):
    queryset = Category.objects.all().order_by("id")
    serializer_class = CategoryListSerializer
    permission_classes = [AllowAny]


class AuthorListView(generics.ListAPIView):
    queryset = Author.objects.all().order_by("id")
    serializer_class = AuthorListSerializer
    permission_classes = [AllowAny]


class PublisherListView(generics.ListAPIView):
    queryset = Publisher.objects.all().order_by("id")
    serializer_class = PublisherListSerializer
    permission_classes = [AllowAny]


@api_view(["GET"])
@permission_classes([AllowAny])
def serve_resource_cover(request, path):
    """
    Serve a cover image only if the requesting user can access
    the associated resource.

    Original PDF and EPUB resource files remain private.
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
        .only("id", "cover_image", "status", "access_policy")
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

    return FileResponse(
        image_file,
        content_type=content_type or "application/octet-stream",
    )
