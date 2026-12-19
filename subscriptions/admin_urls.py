from django.urls import path

from .admin_views import (
    AdminSubscriptionCancelView,
    AdminSubscriptionCreateView,
    AdminSubscriptionRenewView,
)

urlpatterns = [
    path(
        "subscriptions/",
        AdminSubscriptionCreateView.as_view(),
        name="admin-subscription-create",
    ),
    path(
        "subscriptions/<int:pk>/renew/",
        AdminSubscriptionRenewView.as_view(),
        name="admin-subscription-renew",
    ),
    path(
        "subscriptions/<int:pk>/cancel/",
        AdminSubscriptionCancelView.as_view(),
        name="admin-subscription-cancel",
    ),
]