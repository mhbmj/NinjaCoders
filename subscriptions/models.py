import math

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class SubscriptionPlan(models.Model):
    title = models.CharField(max_length=100)
    duration_days = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    price = models.DecimalField(max_digits=10, decimal_places=2)
    download_limit = models.PositiveIntegerField()
    is_active = models.BooleanField(default=True)
    collections = models.ManyToManyField(
        "resources.Collection", through="PlanCollection", related_name="subscription_plans", blank=True
    )

    class Meta:
        db_table = "subscription_plans"
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(duration_days__gt=0),
                name="plan_duration_days_positive",
            ),
        ]

    def __str__(self):
        return self.title


class PlanCollection(models.Model):
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.CASCADE)
    collection = models.ForeignKey("resources.Collection", on_delete=models.CASCADE)

    class Meta:
        db_table = "plan_collections"
        constraints = [
            models.UniqueConstraint(fields=["plan", "collection"], name="unique_plan_collection"),
        ]


class UserSubscription(models.Model):
    # فقط محاسبه می‌شود و در دیتابیس ذخیره نمی‌شود: اشتراکی که زمان شروعش نرسیده
    SCHEDULED = "scheduled"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        EXPIRED = "expired", "Expired"
        CANCELED = "canceled", "Canceled"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="subscriptions",
    )
    plan = models.ForeignKey(
        SubscriptionPlan,
        on_delete=models.PROTECT,
        related_name="user_subscriptions",
    )
    start_date = models.DateTimeField()
    end_date = models.DateTimeField()
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="assigned_subscriptions",
    )

    class Meta:
        db_table = "user_subscriptions"
        ordering = ["-start_date", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user"],
                condition=Q(status="active"),
                name="one_active_subscription_per_user",
            ),
            models.CheckConstraint(
                condition=Q(end_date__gt=F("start_date")),
                name="subscription_end_after_start",
            ),
        ]

    def __str__(self):
        return f"{self.user} - {self.plan} ({self.status})"

    @property
    def effective_status(self):
        """وضعیت واقعی بر اساس زمان سرور: start_date <= الان < end_date."""
        if self.status == self.Status.ACTIVE:
            now = timezone.now()
            if self.end_date <= now:
                return self.Status.EXPIRED
            if self.start_date > now:
                return self.SCHEDULED
        return self.status

    @property
    def days_remaining(self):
        if self.effective_status != self.Status.ACTIVE:
            return 0
        seconds = (self.end_date - timezone.now()).total_seconds()
        return max(0, math.ceil(seconds / 86400))


class SubscriptionOperation(models.Model):
    """کلیدهای پردازش‌شده‌ی عملیات مدیریتی؛ برای جلوگیری از اعمال دوباره‌ی یک درخواست."""

    class Operation(models.TextChoices):
        ACTIVATE = "activate", "Activate"
        RENEW = "renew", "Renew"

    key = models.CharField(max_length=128, unique=True)
    operation = models.CharField(max_length=20, choices=Operation.choices)
    request_hash = models.CharField(max_length=64)
    subscription = models.ForeignKey(
        UserSubscription,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="operations",
    )
    performed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="subscription_operations",
    )
    response_status = models.PositiveSmallIntegerField()
    response_body = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "subscription_operations"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.operation}:{self.key}"
