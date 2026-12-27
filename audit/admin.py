from django.contrib import admin
from django.db import transaction

from .models import AuditLog, record_action


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "actor", "action_type", "target_entity", "target_id", "result")
    list_filter = ("action_type", "created_at", ("actor", admin.RelatedOnlyFieldListFilter))
    list_select_related = ("actor",)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class AuditedDeletionMixin:
    @transaction.atomic
    def delete_model(self, request, obj):
        record_action(request.user, self.delete_action, obj)
        super().delete_model(request, obj)

    @transaction.atomic
    def delete_queryset(self, request, queryset):
        for target in queryset.select_for_update():
            record_action(request.user, self.delete_action, target)
        super().delete_queryset(request, queryset)
