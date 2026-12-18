from django.utils import timezone

from .models import UserSubscription


def get_current_subscription(user):
    now = timezone.now()
    subscriptions = UserSubscription.objects.select_related("plan").filter(user=user)

    # ۱) اشتراکی که همین الان فعال است: start_date <= الان < end_date
    active_now = (
        subscriptions.filter(
            status=UserSubscription.Status.ACTIVE,
            start_date__lte=now,
            end_date__gt=now,
        )
        .order_by("-end_date", "-id")
        .first()
    )
    if active_now is not None:
        return active_now

    # ۲) اشتراکی که زمان شروعش هنوز نرسیده
    upcoming = (
        subscriptions.filter(
            status=UserSubscription.Status.ACTIVE,
            start_date__gt=now,
        )
        .order_by("start_date", "id")
        .first()
    )
    if upcoming is not None:
        return upcoming

    # ۳) آخرین اشتراک گذشته (منقضی یا لغوشده)
    return subscriptions.order_by("-end_date", "-id").first()