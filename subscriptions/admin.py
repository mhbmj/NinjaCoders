from django.contrib import admin

from audit.admin import AuditedDeletionMixin
from audit.models import record_action

from .models import SubscriptionPlan, UserSubscription


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ("title", "duration_days", "price", "download_limit", "is_active")
    list_filter = ("is_active",)


@admin.register(UserSubscription)
class UserSubscriptionAdmin(AuditedDeletionMixin, admin.ModelAdmin):
    delete_action = "subscription.delete"

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if not change or form.changed_data:
            action = "subscription.change" if change else "subscription.create"
            record_action(request.user, action, obj)

    list_display = ("user", "plan", "status", "start_date", "end_date")
    list_filter = ("status", "plan")
    search_fields = ("user__username", "user__email")