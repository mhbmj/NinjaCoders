from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class CustomPermission(models.Model):
    """
    مجوز اختصاصی برای یک کاربر یا یک گروه روی یک منبع یا مجموعه.
    هر نوع عملیات جداگانه مجوز می‌گیرد؛ مثلاً مجوز download شامل online_read نیست.
    """

    class PermissionType(models.TextChoices):
        VIEW_METADATA = "view_metadata", "View metadata"
        PREVIEW = "preview", "Preview"
        ONLINE_READ = "online_read", "Online read"
        DOWNLOAD = "download", "Download"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="custom_permissions",
    )
    group = models.ForeignKey(
        "auth.Group",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="custom_permissions",
    )
    resource = models.ForeignKey(
        "resources.DigitalResource",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="custom_permissions",
    )
    collection = models.ForeignKey(
        "resources.Collection",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="custom_permissions",
    )
    permission_type = models.CharField(
        max_length=30, choices=PermissionType.choices
    )
    start_date = models.DateTimeField(default=timezone.now)
    end_date = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="granted_permissions",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "custom_permissions"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(resource__isnull=False, collection__isnull=True)
                    | Q(resource__isnull=True, collection__isnull=False)
                ),
                name="custom_permission_exactly_one_target",
            ),
            models.CheckConstraint(
                condition=(
                    Q(user__isnull=False, group__isnull=True)
                    | Q(user__isnull=True, group__isnull=False)
                ),
                name="custom_permission_exactly_one_subject",
            ),
            models.CheckConstraint(
                condition=Q(end_date__isnull=True) | Q(end_date__gt=F("start_date")),
                name="custom_permission_end_after_start",
            ),
            models.CheckConstraint(
                condition=Q(
                    permission_type__in=[
                        "view_metadata",
                        "preview",
                        "online_read",
                        "download",
                    ]
                ),
                name="custom_permission_valid_type",
            ),
        ]

    def __str__(self):
        subject = self.user or self.group
        target = f"resource {self.resource_id}" if self.resource_id else f"collection {self.collection_id}"
        return f"{subject} - {self.permission_type} - {target}"
