from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.tokens import RefreshToken


def check_session(user, token):
    # Tokens issued before the migration belong to generation zero.
    if token.get("session_version", 0) != user.session_version:
        raise AuthenticationFailed("این نشست دیگر معتبر نیست.", code="session_revoked")
    if not user.is_active or user.account_status != "active":
        raise PermissionDenied("حساب کاربری فعال نیست.")


class ActiveAccountJWTAuthentication(JWTAuthentication):
    """در هر درخواست، وضعیت حساب را چک می‌کند."""

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        check_session(user, validated_token)
        return user


class SessionRefreshToken(RefreshToken):
    def verify(self):
        super().verify()
        # The refresh endpoint does not run the access-token authenticator.
        ActiveAccountJWTAuthentication().get_user(self)
