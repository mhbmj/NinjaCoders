
import uuid
from pathlib import Path

from django.conf import settings
from django.core.validators import MinValueValidator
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
    is_author = models.BooleanField(default=True)
    is_translator = models.BooleanField(default=False)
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
        INHERIT = "inherit", "Inherit from collections"
        CONFIDENTIAL = "confidential", "Confidential"

    class Calendar(models.TextChoices):
        JALALI = "jalali", "Jalali"
        GREGORIAN = "gregorian", "Gregorian"

    class OriginalLanguage(models.TextChoices):
        PERSIAN = "fa", "Persian"
        ENGLISH = "en", "English"
        ARABIC = "ar", "Arabic"
        FRENCH = "fr", "French"
        GERMAN = "de", "German"
        OTHER = "other", "Other"

    id = models.AutoField(primary_key=True)

    title = models.CharField(
        max_length=255,
        blank=True,
    )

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
        null=True,
        blank=True,
    )

    tags = models.ManyToManyField("Tag", through="ResourceTag", related_name="resources", blank=True)
    collections = models.ManyToManyField(
        "Collection", through="CollectionResource", related_name="resources", blank=True,
    )

    @property
    def effective_access_policy(self):
        if self.access_policy != self.AccessPolicy.INHERIT:
            return self.access_policy
        groups = list(self.collections.all())
        if not groups or any(group.is_confidential for group in groups):
            return self.AccessPolicy.CONFIDENTIAL
        return self.AccessPolicy.MEMBERS

    authors = models.ManyToManyField(
        Author,
        through="ResourceAuthor",
        related_name="resources",
        blank=True,
    )

    translators = models.ManyToManyField(
        Author,
        through="ResourceTranslator",
        related_name="translations",
        blank=True,
    )

    page_count = models.PositiveIntegerField(
        blank=True,
        null=True,
        validators=[MinValueValidator(1)],
    )

    original_language = models.CharField(
        max_length=10,
        blank=True,
        null=True,
        choices=OriginalLanguage.choices,
    )

    calendar_type = models.CharField(
        max_length=10,
        choices=Calendar.choices,
        null=True,
        blank=True,
    )

    publication_year = models.IntegerField(
        null=True,
        blank=True,
    )

    language = models.CharField(
        max_length=10,
        default="fa",
        blank=True,
    )

    isbn = models.CharField(
        max_length=20,
        null=True,
        blank=True,
    )

    description = models.TextField(
        null=True,
        blank=True,
    )

    file_path = models.FileField(
        upload_to=resource_upload_to,
        max_length=500,
        null=True,
        blank=True,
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
        null=True,
        blank=True,
    )

    file_size = models.PositiveBigIntegerField(
        null=True,
        blank=True,
    )

    file_hash = models.CharField(
        max_length=64,
        unique=True,
        null=True,
        blank=True,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )

    access_policy = models.CharField(
        max_length=20,
        choices=AccessPolicy.choices,
        null=True,
        blank=True,
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_resources",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    version = models.PositiveIntegerField(default=1)

    class Meta:
        db_table = "digital_resources"
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(page_count__isnull=True)
                    | models.Q(page_count__gt=0)
                ),
                name="digital_resources_positive_page_count",
            ),
        ]

    def __str__(self):
        return self.title or f"Draft Resource #{self.pk}"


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


class ResourceTranslator(models.Model):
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
        db_table = "resource_translators"
        constraints = [
            models.UniqueConstraint(
                fields=["resource", "author"],
                name="unique_resource_translator",
            ),
        ]

    def __str__(self):
        return f"{self.resource.title} - {self.author.name}"


class Tag(models.Model):
    title = models.CharField(max_length=50)
    slug = models.SlugField(unique=True, allow_unicode=True)

    class Meta:
        db_table = "tags"
        ordering = ["title", "id"]

    def __str__(self):
        return self.title


class Collection(models.Model):
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    is_confidential = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "collections"
        ordering = ["title", "id"]

    def __str__(self):
        return self.title


class ResourceTag(models.Model):
    resource = models.ForeignKey(DigitalResource, on_delete=models.CASCADE)
    tag = models.ForeignKey(Tag, on_delete=models.CASCADE)

    class Meta:
        db_table = "resource_tags"
        constraints = [
            models.UniqueConstraint(fields=["resource", "tag"], name="unique_resource_tag"),
        ]


class CollectionResource(models.Model):
    collection = models.ForeignKey(Collection, on_delete=models.CASCADE)
    resource = models.ForeignKey(DigitalResource, on_delete=models.CASCADE)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "collection_resources"
        constraints = [
            models.UniqueConstraint(fields=["collection", "resource"], name="unique_collection_resource"),
        ]
