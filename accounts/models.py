from django.contrib.auth.models import AbstractUser
from django.db import models


class CustomUser(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        LIBRARIAN = "LIBRARIAN", "Librarian"
        MEMBER = "MEMBER", "Member"
        RESEARCHER = "RESEARCHER", "Researcher"
        GUEST = "GUEST", "Guest"

    class AccountStatus(models.TextChoices):
        ACTIVE = "active", "Active"
        INACTIVE = "inactive", "Inactive"
        BLOCKED = "blocked", "Blocked"

    email = models.EmailField(unique=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.MEMBER)
    phone_number = models.CharField(max_length=20, null=True, blank=True)
    session_version = models.PositiveIntegerField(default=0, editable=False)
    account_status = models.CharField(
        max_length=20, choices=AccountStatus.choices, default=AccountStatus.ACTIVE
    )

    class Meta:
        db_table = "users"

    def __str__(self):
        return self.username


class LoginFailure(models.Model):
    """One shared counter per account, independent of the login identifier."""

    user = models.OneToOneField(CustomUser, on_delete=models.CASCADE, primary_key=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    locked_until = models.DateTimeField(null=True)


class ProfileAvatar(models.Model):
    """Keep the private thumbnail out of normal user and authentication queries."""

    user = models.OneToOneField(CustomUser, on_delete=models.CASCADE, primary_key=True)
    jpeg = models.BinaryField()


class Favorite(models.Model):
    user = models.ForeignKey(CustomUser, on_delete=models.CASCADE, related_name="favorites")
    resource = models.ForeignKey("resources.DigitalResource", on_delete=models.CASCADE, related_name="favorites")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "user_favorites"
        constraints = [
            models.UniqueConstraint(fields=["user", "resource"], name="unique_user_favorite"),
        ]
        indexes = [models.Index(fields=["user", "-created_at", "-id"], name="user_favorites_recent")]
