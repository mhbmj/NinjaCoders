from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .favorites import FavoriteListView, FavoriteView
from .library import LibrarySummaryView
from .password_reset import PasswordResetConfirmView, PasswordResetRequestView
from .serializers import SessionRefreshSerializer
from .views import ChangePasswordView, LoginView, LogoutView, MeView, RegisterView

urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("token/refresh/", TokenRefreshView.as_view(serializer_class=SessionRefreshSerializer), name="auth-token-refresh"),
    path("me/password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("me/library/", LibrarySummaryView.as_view(), name="auth-library-summary"),
    path("me/favorites/", FavoriteListView.as_view(), name="auth-favorites"),
    path("me/favorites/<int:pk>/", FavoriteView.as_view(), name="auth-favorite"),
    path("password-reset/", PasswordResetRequestView.as_view(), name="auth-password-reset"),
    path("password-reset/confirm/", PasswordResetConfirmView.as_view(), name="auth-password-reset-confirm"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
]
