
import uuid
from pathlib import Path

from django.conf import settings
from django.db import models


def resource_upload_to(instance, filename):
    """Generate a unique UUID filename for uploaded resources."""
    extension = Path(filename).suffix.lower()
    unique_filename = f"{uuid.uuid4().hex}{extension}"
    return f"resources/{unique_filename}"


def cover_upload_to(instance, filename):
    """Generate a unique UUID filename for cover images."""
    extension = Path(filename).suffix.lower()
    unique_filename = f"{uuid.uuid4().hex}{extension}"
    return f"resource_covers/{unique_filename}"


class Category(models.Model):
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=100)
    slug = models.SlugField(max_length=100, unique=True)
    description = models.TextField(null=True, blank=True)

    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="subcategories",
    )

    class Meta:
        db_table = "categories"

    def __str__(self):
        return self.name


class Author(models.Model):
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=150)
    biography = models.TextField(null=True, blank=True)

    class Meta:
        db_table = "authors"

    def __str__(self):
        return self.name


class Publisher(models.Model):
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=150)

    class Meta:
        db_table = "publishers"

    def __str__(self):
        return self.name


class DigitalResource(models.Model):

    class FileType(models.TextChoices):
        PDF = "pdf", "PDF"
        EPUB = "epub", "EPUB"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    class AccessPolicy(models.TextChoices):
        PUBLIC = "public", "Public"
        MEMBERS = "members", "Members"
        CONFIDENTIAL = "confidential", "Confidential"

    id = models.AutoField(primary_key=True)
    title = models.CharField(max_length=255)

    publisher = models.ForeignKey(
        Publisher,
        on_delete=models.PROTECT,
        related_name="resources",
        null=True,
        blank=True,
    )

    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="resources",
    )

    authors = models.ManyToManyField(
        Author,
        through="ResourceAuthor",
        related_name="resources",
        blank=True,
    )

    class Calendar(models.TextChoices):
        JALALI = "jalali", "Jalali"
        GREGORIAN = "gregorian", "Gregorian"

    calendar_type = models.CharField(
        max_length=10, choices=Calendar.choices, null=True, blank=True,
    )

    publication_year = models.IntegerField(
        null=True,
        blank=True,
    )

    language = models.CharField(max_length=10, default="fa")
    isbn = models.CharField(max_length=20, null=True, blank=True)
    description = models.TextField(null=True, blank=True)

    file_path = models.FileField(
        upload_to=resource_upload_to,
        max_length=500,
    )

    cover_image = models.ImageField(
        upload_to=cover_upload_to,
        max_length=500,
        null=True,
        blank=True,
    )

    file_type = models.CharField(
        max_length=10,
        choices=FileType.choices,
    )

    file_size = models.PositiveBigIntegerField()
    file_hash = models.CharField(max_length=64, unique=True)

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )

    access_policy = models.CharField(
        max_length=20,
        choices=AccessPolicy.choices,
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_resources",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "digital_resources"

    def __str__(self):
        return self.title


class ResourceAuthor(models.Model):
    id = models.AutoField(primary_key=True)

    resource = models.ForeignKey(
        DigitalResource,
        on_delete=models.CASCADE,
    )

    author = models.ForeignKey(
        Author,
        on_delete=models.CASCADE,
    )

    class Meta:
        db_table = "resource_authors"

    def __str__(self):
        return f"{self.resource.title} - {self.author.name}"
