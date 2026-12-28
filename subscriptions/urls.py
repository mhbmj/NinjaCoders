from django.urls import path

from .views import MySubscriptionView, PlanListView

urlpatterns = [
    path("subscription-plans/", PlanListView.as_view(), name="subscription-plans"),
    path("subscriptions/me/", MySubscriptionView.as_view(), name="subscription-me"),
]