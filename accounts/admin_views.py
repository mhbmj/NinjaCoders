from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.models import record_action

from .admin_serializers import AdminUserSerializer, AdminUserUpdateSerializer
from .permissions import IsAdminUser

User = get_user_model()


class AdminUserPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class AdminUserListView(generics.ListAPIView):
    serializer_class = AdminUserSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = AdminUserPagination

    def list(self, request, *args, **kwargs):
        params = request.query_params

        role = params.get("role")
        if role and role not in User.Role.values:
            return Response(
                {"detail": "مقدار role نامعتبر است.", "code": "invalid_filter"},
                status=400,
            )

        account_status = params.get("account_status")
        if account_status and account_status not in User.AccountStatus.values:
            return Response(
                {
                    "detail": "مقدار account_status نامعتبر است.",
                    "code": "invalid_filter",
                },
                status=400,
            )

        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        queryset = User.objects.all().order_by("id")
        params = self.request.query_params

        role = params.get("role")
        if role:
            queryset = queryset.filter(role=role)

        account_status = params.get("account_status")
        if account_status:
            queryset = queryset.filter(account_status=account_status)

        search = params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(username__icontains=search) | Q(email__icontains=search)
            )
        return queryset


class AdminUserDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    @transaction.atomic
    def patch(self, request, pk):
        user = get_object_or_404(User.objects.select_for_update(), pk=pk)

        if user.pk == request.user.pk:
            return Response(
                {
                    "detail": "مدیر نمی‌تواند نقش یا وضعیت حساب خودش را تغییر دهد.",
                    "code": "cannot_modify_self",
                },
                status=400,
            )

        serializer = AdminUserUpdateSerializer(user, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(
                {
                    "detail": "ورودی نامعتبر است.",
                    "code": "validation_error",
                    "errors": serializer.errors,
                },
                status=400,
            )
        if not serializer.validated_data:
            return Response(
                {
                    "detail": "هیچ فیلد قابل تغییری ارسال نشده است.",
                    "code": "empty_update",
                },
                status=400,
            )

        changes = [field for field, value in serializer.validated_data.items()
                   if getattr(user, field) != value]
        serializer.save()
        for field in changes:
            record_action(request.user, f"user.{field}.change", user)
        return Response(AdminUserSerializer(user).data)