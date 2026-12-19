from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminUser

from .admin_serializers import AdminSubscriptionSerializer
from .operations import (
    SubscriptionError,
    activate_subscription,
    cancel_subscription,
    make_request_hash,
    renew_subscription,
    run_idempotent,
)


def error_response(error):
    body = {"detail": error.detail, "code": error.code}
    if error.errors:
        body["errors"] = error.errors
    return Response(body, status=error.status)


def _idempotency_key(request):
    key = request.headers.get("Idempotency-Key", "").strip()
    if not key or len(key) > 128:
        raise SubscriptionError(
            400,
            "idempotency_key_required",
            "هدر Idempotency-Key الزامی است (حداکثر ۱۲۸ کاراکتر).",
        )
    return key


def _require_int(data, field):
    value = data.get(field) if isinstance(data, dict) else None
    if isinstance(value, bool) or not isinstance(value, int):
        raise SubscriptionError(
            400,
            "validation_error",
            "ورودی نامعتبر است.",
            errors={field: ["این فیلد الزامی است و باید عدد صحیح باشد."]},
        )
    return value


def _optional_int(data, field):
    if not isinstance(data, dict) or data.get(field) is None:
        return None
    return _require_int(data, field)


class AdminSubscriptionCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request):
        try:
            key = _idempotency_key(request)
            user_id = _require_int(request.data, "user_id")
            plan_id = _require_int(request.data, "plan_id")
            request_hash = make_request_hash(
                operation="activate", user_id=user_id, plan_id=plan_id
            )

            def action():
                subscription = activate_subscription(request.user, user_id, plan_id)
                return 201, AdminSubscriptionSerializer(subscription).data, subscription

            status_code, body = run_idempotent(
                key=key,
                operation="activate",
                request_hash=request_hash,
                admin=request.user,
                action=action,
            )
        except SubscriptionError as error:
            return error_response(error)
        return Response(body, status=status_code)


class AdminSubscriptionRenewView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, pk):
        try:
            key = _idempotency_key(request)
            plan_id = _optional_int(request.data, "plan_id")
            request_hash = make_request_hash(
                operation="renew", subscription_id=pk, plan_id=plan_id
            )

            def action():
                subscription, renewal_base = renew_subscription(
                    request.user, pk, plan_id
                )
                body = dict(AdminSubscriptionSerializer(subscription).data)
                body["renewal_base"] = renewal_base
                return 200, body, subscription

            status_code, body = run_idempotent(
                key=key,
                operation="renew",
                request_hash=request_hash,
                admin=request.user,
                action=action,
            )
        except SubscriptionError as error:
            return error_response(error)
        return Response(body, status=status_code)


class AdminSubscriptionCancelView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, pk):
        try:
            subscription = cancel_subscription(request.user, pk)
        except SubscriptionError as error:
            return error_response(error)
        return Response(AdminSubscriptionSerializer(subscription).data)