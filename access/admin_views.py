from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminUser
from audit.models import AuditLog, record_action
from resources.models import Collection, DigitalResource

from .admin_serializers import AdminPermissionSerializer, PermissionGrantSerializer
from .models import CustomPermission

User = get_user_model()
MAX_DB_INTEGER = 2147483647


class PermissionApiError(Exception):
    def __init__(self, status, code, detail):
        super().__init__(detail)
        self.status = status
        self.code = code
        self.detail = detail


def error_response(error):
    return Response({"detail": error.detail, "code": error.code}, status=error.status)


class AdminPermissionPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


def _revokers(page):
    """Fetch successful revocations for this page in one query, newest first."""
    events = AuditLog.objects.filter(
        action_type="permission.revoke",
        target_entity=CustomPermission._meta.db_table,
        target_id__in=[item.pk for item in page if item.revoked_at],
        result="success",
    ).values_list("target_id", "actor_id", "actor__username")
    actors = {}
    for pk, actor_id, username in events:
        actors.setdefault(pk, {"id": actor_id, "username": username})
    return actors


def _positive_int_filter(params, name):
    raw = params.get(name)
    if raw in (None, ""):
        return None
    try:
        value = int(raw)
    except ValueError:
        value = 0
    if value < 1 or value > MAX_DB_INTEGER:
        raise PermissionApiError(400, "invalid_filter", f"مقدار {name} نامعتبر است.")
    return value


def _bool_filter(params, name):
    raw = params.get(name)
    if raw in (None, ""):
        return None
    lowered = raw.strip().lower()
    if lowered in ("true", "1"):
        return True
    if lowered in ("false", "0"):
        return False
    raise PermissionApiError(400, "invalid_filter", f"مقدار {name} نامعتبر است.")


class AdminGroupListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        groups = Group.objects.order_by("name", "id").values("id", "name")
        paginator = AdminPermissionPagination()
        page = paginator.paginate_queryset(groups, request, view=self)
        return paginator.get_paginated_response(page)


class AdminPermissionListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        params = request.query_params
        try:
            user_id = _positive_int_filter(params, "user_id")
            group_id = _positive_int_filter(params, "group_id")
            resource_id = _positive_int_filter(params, "resource_id")
            collection_id = _positive_int_filter(params, "collection_id")
            is_active = _bool_filter(params, "is_active")
            permission_type = params.get("permission_type") or None
            if permission_type and permission_type not in CustomPermission.PermissionType.values:
                raise PermissionApiError(
                    400, "invalid_filter", "مقدار permission_type نامعتبر است."
                )
        except PermissionApiError as error:
            return error_response(error)

        queryset = CustomPermission.objects.select_related(
            "user", "group", "resource", "collection", "granted_by"
        ).order_by("-created_at", "-id")
        if user_id is not None:
            queryset = queryset.filter(user_id=user_id)
        if group_id is not None:
            queryset = queryset.filter(group_id=group_id)
        if resource_id is not None:
            queryset = queryset.filter(resource_id=resource_id)
        if collection_id is not None:
            queryset = queryset.filter(collection_id=collection_id)
        if permission_type:
            queryset = queryset.filter(permission_type=permission_type)
        if is_active is not None:
            queryset = queryset.filter(is_active=is_active)

        paginator = AdminPermissionPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        data = AdminPermissionSerializer(page, many=True, context={"revokers": _revokers(page)}).data
        return paginator.get_paginated_response(data)

    def post(self, request):
        serializer = PermissionGrantSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "detail": "ورودی نامعتبر است.",
                    "code": "validation_error",
                    "errors": serializer.errors,
                },
                status=400,
            )
        data = serializer.validated_data
        batch = "permission_types" in data
        operations = data["permission_types"] if batch else [data["permission_type"]]

        try:
            with transaction.atomic():
                # Serialize grants on the target, even when it has no permissions yet.
                if data.get("collection_id") is not None:
                    try:
                        target = {"collection": Collection.objects.select_for_update().get(
                            pk=data["collection_id"]
                        )}
                    except Collection.DoesNotExist:
                        raise PermissionApiError(404, "collection_not_found", "مجموعه پیدا نشد.")
                else:
                    try:
                        target = {"resource": DigitalResource.objects.select_for_update().get(
                            pk=data["resource_id"]
                        )}
                    except DigitalResource.DoesNotExist:
                        raise PermissionApiError(404, "resource_not_found", "منبع پیدا نشد.")

                user = group = None
                if data.get("user_id") is not None:
                    try:
                        user = User.objects.get(pk=data["user_id"])
                    except User.DoesNotExist:
                        raise PermissionApiError(404, "user_not_found", "کاربر پیدا نشد.")
                else:
                    try:
                        group = Group.objects.get(pk=data["group_id"])
                    except Group.DoesNotExist:
                        raise PermissionApiError(404, "group_not_found", "گروه پیدا نشد.")

                # Half-open intervals [start, end) allow consecutive grants.
                duplicates = CustomPermission.objects.filter(
                    **target,
                    user=user,
                    group=group,
                    permission_type__in=operations,
                    is_active=True,
                    revoked_at__isnull=True,
                ).filter(Q(end_date__isnull=True) | Q(end_date__gt=data["start_date"]))
                if data["end_date"] is not None:
                    duplicates = duplicates.filter(start_date__lt=data["end_date"])
                conflicts = sorted(set(duplicates.values_list("permission_type", flat=True)))
                if conflicts and batch:
                    return Response({
                        "code": "duplicate_permission",
                        "detail": "بعضی از مجوزهای انتخاب‌شده در این بازه ثبت شده‌اند.",
                        "conflicts": conflicts,
                    }, status=409)
                if conflicts:
                    raise PermissionApiError(
                        409,
                        "duplicate_permission",
                        "بازهٔ اعتبار با مجوز دیگری برای همین دریافت‌کننده، هدف و عملیات هم‌پوشانی دارد.",
                    )

                granted = []
                for operation in operations:
                    permission = CustomPermission.objects.create(
                        user=user,
                        group=group,
                        **target,
                        permission_type=operation,
                        start_date=data["start_date"],
                        end_date=data["end_date"],
                        granted_by=request.user,
                    )
                    record_action(request.user, "permission.grant", permission)
                    granted.append(permission)
        except PermissionApiError as error:
            return error_response(error)

        return Response(AdminPermissionSerializer(granted if batch else granted[0], many=batch).data, status=201)


class AdminPermissionRevokeView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, pk):
        if not isinstance(request.data, dict):
            return Response(
                {
                    "detail": "بدنه‌ی درخواست باید یک شیء JSON باشد.",
                    "code": "validation_error",
                },
                status=400,
            )

        try:
            with transaction.atomic():
                try:
                    permission = CustomPermission.objects.select_for_update().get(pk=pk)
                except CustomPermission.DoesNotExist:
                    raise PermissionApiError(404, "permission_not_found", "مجوز پیدا نشد.")
                if not permission.is_active or permission.revoked_at is not None:
                    raise PermissionApiError(
                        409, "already_revoked", "این مجوز قبلاً لغو شده است."
                    )
                permission.is_active = False
                permission.revoked_at = timezone.now()
                permission.save(update_fields=["is_active", "revoked_at"])
                record_action(request.user, "permission.revoke", permission)
        except PermissionApiError as error:
            return error_response(error)

        actor = {"id": request.user.pk, "username": request.user.username}
        return Response(AdminPermissionSerializer(permission, context={"revokers": {pk: actor}}).data)
