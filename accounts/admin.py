from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from audit.admin import AuditedDeletionMixin
from audit.models import record_action

from .models import CustomUser


@admin.register(CustomUser)
class CustomUserAdmin(AuditedDeletionMixin, UserAdmin):
    delete_action = "user.delete"

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if not change:
            record_action(request.user, "user.create", obj)
            return
        for field in ("role", "account_status", "is_active", "is_staff", "is_superuser",
                      "groups", "user_permissions"):
            if field in form.changed_data:
                record_action(request.user, f"user.{field}.change", obj)

    fieldsets = UserAdmin.fieldsets + (
        ("اطلاعات تکمیلی", {"fields": ("role", "phone_number", "account_status")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("اطلاعات تکمیلی", {
            "fields": ("email", "first_name", "last_name",
                       "role", "phone_number", "account_status"),
        }),
    )
    list_display = ("username", "email", "role", "account_status", "is_staff")
    list_filter = ("role", "account_status")
    search_fields = ("username", "email")