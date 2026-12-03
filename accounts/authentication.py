from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication


class ActiveAccountJWTAuthentication(JWTAuthentication):
    """در هر درخواست، وضعیت حساب را چک می‌کند."""

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if user.account_status != "active":
            raise PermissionDenied("حساب کاربری فعال نیست.")
        return user