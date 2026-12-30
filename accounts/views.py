from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from rest_framework import generics, permissions
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from .authentication import check_session
from .serializers import (ChangePasswordSerializer, CustomTokenObtainPairSerializer, ProfileUpdateSerializer,
                          RegisterSerializer, UserSerializer)


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=201)


@method_decorator(never_cache, name="dispatch")
@method_decorator(sensitive_post_parameters(), name="dispatch")
class LoginView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer

    def post(self, request, *args, **kwargs):
        try:
            return super().post(request, *args, **kwargs)
        except AuthenticationFailed:
            wait = getattr(request, "login_retry_after", None)
            if not wait:
                raise
            return Response({
                "code": "login_locked",
                "detail": "به دلیل پنج تلاش ناموفق، ورود به این حساب موقتاً بسته شده است.",
                "retry_after": wait,
            }, status=429, headers={"Retry-After": str(wait)})


@method_decorator(never_cache, name="dispatch")
class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        return Response(UserSerializer(serializer.save()).data)


class ChangePasswordThrottle(UserRateThrottle):
    scope = "change_password"
    rate = "5/min"


@method_decorator(never_cache, name="dispatch")
@method_decorator(sensitive_post_parameters(), name="dispatch")
class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ChangePasswordThrottle]

    @transaction.atomic
    def post(self, request):
        user = get_user_model().objects.select_for_update().get(pk=request.user.pk)
        # A concurrent password change may have completed while waiting for the lock.
        check_session(user, request.auth)
        serializer = ChangePasswordSerializer(user, data=request.data)
        serializer.is_valid(raise_exception=True)
        user.set_password(serializer.validated_data["new_password"])
        user.session_version += 1
        user.save(update_fields=["password", "session_version"])
        refresh = CustomTokenObtainPairSerializer.get_token(user)
        return Response({"access": str(refresh.access_token), "refresh": str(refresh)})


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        refresh = request.data.get("refresh")
        if not refresh:
            return Response({"detail": "رفرش‌توکن ارسال نشده است."}, status=400)
        try:
            token = RefreshToken(refresh)
        except TokenError:
            return Response({"detail": "رفرش‌توکن نامعتبر است."}, status=400)
        if str(token.get("user_id")) != str(request.user.id):
            return Response({"detail": "رفرش‌توکن نامعتبر است."}, status=400)
        token.blacklist()
        return Response({"detail": "با موفقیت خارج شدید."}, status=200)
