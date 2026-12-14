from django.utils import timezone

from .models import UserSubscription


def get_current_subscription(user):
    now = timezone.now()
    subscriptions = UserSubscription.objects.select_related("plan").filter(user=user)
    active = (
        subscriptions.filter(status=UserSubscription.Status.ACTIVE, end_date__gt=now)
        .order_by("-end_date", "-id")
        .first()
    )
    if active is not None:
        return active
    return subscriptions.order_by("-end_date", "-id").first()