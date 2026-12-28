from django.contrib import admin

from audit.admin import AuditedDeletionMixin
from audit.models import record_action

from .models import CustomPermission


@admin.register(CustomPermission)
class CustomPermissionAdmin(AuditedDeletionMixin, admin.ModelAdmin):
    delete_action = "permission.delete"

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if not change:
            action = "permission.grant"
        elif not form.changed_data:
            return
        elif ("is_active" in form.changed_data and not obj.is_active
              or "revoked_at" in form.changed_data and obj.revoked_at is not None):
            action = "permission.revoke"
        else:
            action = "permission.change"
        record_action(request.user, action, obj)

    list_display = (
        "id",
        "user",
        "group",
        "resource",
        "collection",
        "permission_type",
        "start_date",
        "end_date",
        "is_active",
        "revoked_at",
    )
    list_filter = ("permission_type", "is_active")
    search_fields = ("user__username", "group__name", "resource__title", "collection__title")
