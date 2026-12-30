from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import generics, permissions
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from .serializers import (CustomTokenObtainPairSerializer, ProfileUpdateSerializer,
                          RegisterSerializer, UserSerializer)


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=201)


class LoginView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


@method_decorator(never_cache, name="dispatch")
class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        return Response(UserSerializer(serializer.save()).data)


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
