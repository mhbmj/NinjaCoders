from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action_type = models.CharField(max_length=50, db_index=True)
    target_entity = models.CharField(max_length=50)
    target_id = models.PositiveBigIntegerField()
    result = models.CharField(max_length=20, default="success")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "audit_logs"
        ordering = ["-created_at", "-pk"]
        default_permissions = ("view",)


def record_action(actor, action_type, target):
    """Call inside the mutation transaction with a server-defined action name."""
    return AuditLog.objects.create(
        actor=actor,
        action_type=action_type,
        target_entity=target._meta.db_table,
        target_id=target.pk,
    )
