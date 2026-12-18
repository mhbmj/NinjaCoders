from django.contrib.auth import get_user_model
from rest_framework import serializers

User = get_user_model()


class AdminUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "role",
            "phone_number",
            "account_status",
            "is_active",
            "date_joined",
            "last_login",
        )
        read_only_fields = fields


class AdminUserUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("role", "account_status")

    def validate_role(self, value):
        if value == User.Role.GUEST:
            raise serializers.ValidationError(
                "نقش GUEST قابل تخصیص به حساب کاربری نیست."
            )
        return value