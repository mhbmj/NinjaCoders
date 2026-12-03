from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import CustomUser


@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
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