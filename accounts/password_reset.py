import hashlib
import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.db import transaction
from django.utils.decorators import method_decorator
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from audit.models import record_action
from .models import LoginFailure
from .serializers import validate_new_password

logger = logging.getLogger(__name__)

REQUEST_MESSAGE = "اگر حسابی با این ایمیل وجود داشته باشد، پیوند بازیابی ارسال می‌شود."
INVALID_LINK = {"code": "invalid_or_expired_link", "detail": "پیوند بازیابی نامعتبر یا منقضی است."}


class _IPThrottle(SimpleRateThrottle):
    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class ResetRequestIPThrottle(_IPThrottle):
    scope = "reset_request_ip"
    rate = "5/min"


class ResetConfirmThrottle(_IPThrottle):
    scope = "reset_confirm"
    rate = "10/min"


class ResetEmailThrottle(SimpleRateThrottle):
    """برای هر ایمیل، چه حساب داشته باشد چه نه."""

    scope = "reset_email"
    rate = "3/hour"

    def get_cache_key(self, request, view):
        email = request.data.get("email") if hasattr(request.data, "get") else None
        if not isinstance(email, str):
            return None
        digest = hashlib.sha256(email.strip().lower().encode()).hexdigest()
        return self.cache_format % {"scope": self.scope, "ident": digest}


class ResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)


class ResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)


def _can_reset(user):
    return user.is_active and user.account_status == "active"


def _send_link(user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    # بعد از # به سرور فرانت فرستاده نمی‌شود و در لاگ آن نمی‌ماند.
    link = f"{settings.FRONTEND_URL}/reset-password#uid={uid}&token={token}"
    try:
        send_mail(
            "بازیابی رمز عبور",
            f"برای تعیین رمز جدید این پیوند را باز کنید (اعتبار ۳۰ دقیقه):\n{link}\n",
            None,
            [user.email],
        )
    except Exception:
        # پاسخ نباید وجود حساب را لو بدهد.
        logger.exception("password reset email was not sent")


@method_decorator(never_cache, name="dispatch")
class PasswordResetRequestView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ResetRequestIPThrottle, ResetEmailThrottle]

    def post(self, request):
        serializer = ResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        matches = get_user_model().objects.filter(email__iexact=serializer.validated_data["email"])
        for user in matches:
            if _can_reset(user):
                _send_link(user)
        return Response({"detail": REQUEST_MESSAGE})


@method_decorator(never_cache, name="dispatch")
@method_decorator(sensitive_post_parameters(), name="dispatch")
class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ResetConfirmThrottle]

    @transaction.atomic
    def post(self, request):
        serializer = ResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            pk = int(urlsafe_base64_decode(data["uid"]).decode())
            user = get_user_model().objects.select_for_update().filter(pk=pk).first()
        except (ValueError, OverflowError):
            user = None
        if user is None or not _can_reset(user) or not default_token_generator.check_token(user, data["token"]):
            return Response(INVALID_LINK, status=400)
        if data["new_password"] != data["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "تکرار رمز با رمز جدید یکسان نیست."})
        validate_new_password(data["new_password"], user, "new_password")

        user.set_password(data["new_password"])
        user.session_version += 1  # همه‌ی نشست‌های قبلی باطل می‌شوند.
        user.save(update_fields=["password", "session_version"])
        LoginFailure.objects.filter(user=user).delete()
        record_action(user, "user.password_reset", user)
        return Response({"detail": "رمز عبور تغییر کرد. دوباره وارد شوید."})
