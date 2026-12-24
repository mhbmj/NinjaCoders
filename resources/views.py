
from pathlib import Path
import mimetypes

from django.contrib.auth import get_user_model
from django.http import FileResponse, Http404

from rest_framework import generics
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response

from .catalog import filter_catalog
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
            .prefetch_related("authors", "translators")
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

        return filter_catalog(queryset, self.request.query_params)

    def perform_create(self, serializer):
        serializer.save()


class ResourceDetailView(generics.RetrieveDestroyAPIView):
    serializer_class = ResourceSerializer
    lookup_field = "pk"

    def get_permissions(self):
        if self.request.method == "DELETE":
            return [CanManageResources()]
        return [AllowAny()]

    def get_queryset(self):
        queryset = (
            DigitalResource.objects
            .select_related("category", "publisher", "created_by")
            .prefetch_related("authors", "translators")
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

    def delete(self, request, *args, **kwargs):
        instance = self.get_object()

        if instance.status == DigitalResource.Status.ARCHIVED:
            return Response(
                {"message": "Resource is already archived."},
                status=400,
            )

        instance.status = DigitalResource.Status.ARCHIVED
        instance.save(update_fields=["status"])

        return Response(
            {"message": "Resource archived successfully."},
            status=200,
        )


class CategoryListView(generics.ListAPIView):
    queryset = Category.objects.all().order_by("id")
    serializer_class = CategoryListSerializer
    permission_classes = [AllowAny]


class AuthorListView(generics.ListAPIView):
    queryset = Author.objects.all().order_by("id")
    serializer_class = AuthorListSerializer
    permission_classes = [AllowAny]


    def get_queryset(self):
        queryset = super().get_queryset()
        for role in ("is_author", "is_translator"):
            if role in self.request.query_params:
                value = self.request.query_params[role].lower()
                if value not in ("true", "false"):
                    raise ValidationError({"errors": {role: ["مقدار باید true یا false باشد."]}})
                queryset = queryset.filter(**{role: value == "true"})
        return queryset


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
