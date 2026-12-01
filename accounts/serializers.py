import re
from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "email", "first_name", "last_name",
                  "role", "phone_number", "account_status", "date_joined")
        read_only_fields = fields


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ("username", "email", "password", "first_name",
                  "last_name", "phone_number")

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("این ایمیل قبلاً ثبت شده است.")
        return value

    def validate_password(self, value):
        if (len(value) < 8 or not re.search(r"[A-Za-z]", value)
                or not re.search(r"\d", value)):
            raise serializers.ValidationError(
                "رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد."
            )
        return value

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["username"] = user.username
        token["role"] = user.role
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        if self.user.account_status != "active":
            raise AuthenticationFailed("حساب کاربری فعال نیست.")
        data["user"] = UserSerializer(self.user).data
        return data