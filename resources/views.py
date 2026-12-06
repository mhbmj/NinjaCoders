
from django.contrib.auth import get_user_model

from rest_framework import generics, status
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
    """Check whether the user can manage library resources."""

    if not user.is_authenticated:
        return False

    if not user.is_active:
        return False

    if user.account_status != User.AccountStatus.ACTIVE:
        return False

    return (
        user.is_superuser
        or user.role in [
            User.Role.ADMIN,
            User.Role.LIBRARIAN,
        ]
    )


def can_access_members_resources(user):
    """Check whether an active member or researcher can access members resources."""

    if not user.is_authenticated:
        return False

    if not user.is_active:
        return False

    return (
        user.role in [
            User.Role.MEMBER,
            User.Role.RESEARCHER,
        ]
        and user.account_status == User.AccountStatus.ACTIVE
    )


class ResourcePagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class CanManageResources(BasePermission):
    """Only active administrators and librarians can manage resources."""

    def has_permission(self, request, view):
        return can_manage_resources(request.user)


class ResourceListCreateView(generics.ListCreateAPIView):
    serializer_class = ResourceSerializer
    pagination_class = ResourcePagination

    def get_permissions(self):
        if self.request.method == "POST":
            return [CanManageResources()]

        return [AllowAny()]

    def get_queryset(self):
        queryset = DigitalResource.objects.select_related(
            "category",
            "publisher",
            "created_by",
        ).prefetch_related("authors")

        if can_manage_resources(self.request.user):
            return queryset.order_by("id")

        queryset = queryset.filter(
            status=DigitalResource.Status.PUBLISHED,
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
                access_policy=DigitalResource.AccessPolicy.PUBLIC,
            )

        return queryset.order_by("id")


class ResourceDetailView(generics.RetrieveAPIView):
    serializer_class = ResourceSerializer

    def get_permissions(self):
        if self.request.method == "DELETE":
            return [CanManageResources()]

        return [AllowAny()]

    def get_queryset(self):
        queryset = DigitalResource.objects.select_related(
            "category",
            "publisher",
            "created_by",
        ).prefetch_related("authors")

        if can_manage_resources(self.request.user):
            return queryset

        queryset = queryset.filter(
            status=DigitalResource.Status.PUBLISHED,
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
                access_policy=DigitalResource.AccessPolicy.PUBLIC,
            )

        return queryset

    def delete(self, request, *args, **kwargs):
        resource = self.get_object()

        if resource.status == DigitalResource.Status.ARCHIVED:
            return Response(
                {"detail": "This resource is already archived."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        resource.status = DigitalResource.Status.ARCHIVED
        resource.save(update_fields=["status"])

        return Response(
            {"detail": "Resource archived successfully."},
            status=status.HTTP_200_OK,
        )


class CategoryListView(generics.ListAPIView):
    queryset = Category.objects.all().order_by("name")
    serializer_class = CategoryListSerializer
    permission_classes = [AllowAny]


class AuthorListView(generics.ListAPIView):
    queryset = Author.objects.all().order_by("name")
    serializer_class = AuthorListSerializer
    permission_classes = [AllowAny]


class PublisherListView(generics.ListAPIView):
    queryset = Publisher.objects.all().order_by("name")
    serializer_class = PublisherListSerializer
    permission_classes = [AllowAny]
