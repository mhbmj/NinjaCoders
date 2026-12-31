import logging

from django.conf import settings
from django.db import DatabaseError, models, transaction

logger = logging.getLogger(__name__)


class AuditLog(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action_type = models.CharField(max_length=50, db_index=True)
    # Capture the editor's username at replacement time, even if later renamed.
    actor_username = models.CharField(max_length=150, null=True, blank=True)
    previous_version = models.PositiveIntegerField(null=True, blank=True)
    target_entity = models.CharField(max_length=50)
    target_id = models.PositiveBigIntegerField()
    result = models.CharField(max_length=20, default="success")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "audit_logs"
        ordering = ["-created_at", "-pk"]
        default_permissions = ("view",)


def record_action(actor, action_type, target, *, previous_version=None):
    """Call inside the mutation transaction with a server-defined action name."""
    return AuditLog.objects.create(
        actor=actor,
        action_type=action_type,
        previous_version=previous_version,
        actor_username=actor.username if previous_version is not None else None,
        target_entity=target._meta.db_table,
        target_id=target.pk,
    )


class ResourceActivityLog(models.Model):
    class Type(models.TextChoices):
        VIEW_PAGE = "VIEW_PAGE", "View page"
        READ_START = "READ_START", "Read start"
        DOWNLOAD = "DOWNLOAD", "Download"

    id = models.BigAutoField(primary_key=True)
    resource = models.ForeignKey(
        "resources.DigitalResource", on_delete=models.PROTECT, related_name="activity_logs"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="resource_activities",
    )
    event_id = models.UUIDField(unique=True)
    activity_type = models.CharField(max_length=20, choices=Type.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "resource_activity_logs"
        ordering = ["-created_at", "-pk"]
        default_permissions = ("view",)
        indexes = [
            models.Index(fields=["activity_type", "created_at"], name="activity_type_date_idx"),
            models.Index(fields=["resource", "created_at"], name="activity_resource_date_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(activity_type__in=["VIEW_PAGE", "READ_START", "DOWNLOAD"]),
                name="resource_activity_valid_type",
            ),
        ]


def record_activity(user, resource, activity_type, event_id):
    """تکرار همان event_id رکورد تازه نمی‌سازد."""
    return ResourceActivityLog.objects.get_or_create(
        event_id=event_id,
        defaults={
            "resource": resource,
            "activity_type": activity_type,
            "user": user if user.is_authenticated else None,
        },
    )


def record_activity_safely(user, resource, activity_type, event_id):
    """خطای ثبت آمار نباید مطالعه یا دانلود را خراب کند."""
    try:
        with transaction.atomic():
            record_activity(user, resource, activity_type, event_id)
    except DatabaseError:
        logger.exception("resource activity was not recorded")
