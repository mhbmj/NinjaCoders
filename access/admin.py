from django.contrib import admin

from .models import CustomPermission


@admin.register(CustomPermission)
class CustomPermissionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "group",
        "resource",
        "permission_type",
        "start_date",
        "end_date",
        "is_active",
        "revoked_at",
    )
    list_filter = ("permission_type", "is_active")
    search_fields = ("user__username", "resource__title")