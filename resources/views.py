
from django.contrib.auth import get_user_model

from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response

from .models import DigitalResource
from .serializers import ResourceSerializer


User = get_user_model()


def can_manage_resources(user):
    """Check whether a user can manage resources."""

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

        if not can_manage_resources(self.request.user):
            queryset = queryset.filter(
                status=DigitalResource.Status.PUBLISHED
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

        if not can_manage_resources(self.request.user):
            queryset = queryset.filter(
                status=DigitalResource.Status.PUBLISHED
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
