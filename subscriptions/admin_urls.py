from django.urls import path
from .coverage import PlanCoverageView

from .admin_views import (
    AdminSubscriptionCancelView,
    AdminSubscriptionListCreateView,
    AdminSubscriptionRenewView,
)

urlpatterns = [
    path("subscription-plans/<int:pk>/collections/", PlanCoverageView.as_view(), name="admin-plan-collections"),
    path(
        "subscriptions/",
        AdminSubscriptionListCreateView.as_view(),
        name="admin-subscription-create",
    ),
    path(
        "subscriptions/",
        AdminSubscriptionListCreateView.as_view(),
        name="admin-subscription-list",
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
