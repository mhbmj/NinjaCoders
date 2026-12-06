
from pathlib import Path
import mimetypes

from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.db.models import Q
from django.http import FileResponse, Http404

from rest_framework import generics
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

        # Apply access restrictions before search and pagination.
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

        # Search only within resources visible to the current user.
        search_term = self.request.query_params.get("search", "").strip()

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


class PublisherListView(generics.ListAPIView):
    queryset = Publisher.objects.all().order_by("id")
    serializer_class = PublisherListSerializer
    permission_classes = [AllowAny]


def serve_resource_cover(request, path):
    """
    Serve cover images only from the resource_covers directory.
    Original PDF and EPUB resource files remain private.
    """

    # Reject paths that contain directory traversal.
    if not path or Path(path).name != path or path in {".", ".."}:
        raise Http404("Cover image not found.")

    storage_path = f"resource_covers/{path}"

    try:
        image_file = default_storage.open(storage_path, "rb")
    except (FileNotFoundError, OSError):
        raise Http404("Cover image not found.")

    content_type, _ = mimetypes.guess_type(path)

    return FileResponse(
        image_file,
        content_type=content_type or "application/octet-stream",
    )
