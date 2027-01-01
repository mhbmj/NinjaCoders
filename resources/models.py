
import uuid
from pathlib import Path

from django.conf import settings
from django.core.validators import MinValueValidator, MaxValueValidator
from django.db import models

from .search_normalization import normalized


MAX_AUTOMATIC_RECOVERIES = 3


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

    tags = models.ManyToManyField(
        "Tag",
        through="ResourceTag",
        related_name="resources",
        blank=True,
    )

    collections = models.ManyToManyField(
        "Collection",
        through="CollectionResource",
        related_name="resources",
        blank=True,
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

    summary = models.TextField(
        blank=True,
        default="",
    )

    keywords = models.JSONField(
        blank=True,
        default=list,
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
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
    )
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
            models.UniqueConstraint(
                fields=["resource", "tag"],
                name="unique_resource_tag",
            ),
        ]


class CollectionResource(models.Model):
    collection = models.ForeignKey(Collection, on_delete=models.CASCADE)
    resource = models.ForeignKey(DigitalResource, on_delete=models.CASCADE)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "collection_resources"
        constraints = [
            models.UniqueConstraint(
                fields=["collection", "resource"],
                name="unique_collection_resource",
            ),
        ]


class ExtractedContent(models.Model):

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PROCESSING = "processing", "Processing"
        READY = "ready", "Ready"
        FAILED = "failed", "Failed"

    resource = models.OneToOneField(
        DigitalResource,
        on_delete=models.CASCADE,
        related_name="extracted_content",
    )

    file_hash = models.CharField(max_length=64)

    attempt_id = models.UUIDField(
        default=uuid.uuid4,
        unique=True,
        editable=False,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )

    content = models.TextField(blank=True, default="")
    # Normalize once per write. Emptying content also clears the search key.
    search_text = models.GeneratedField(
        expression=normalized("content"),
        output_field=models.TextField(),
        db_persist=True,
    )

    indexed_at = models.DateTimeField(null=True, blank=True)

    error_code = models.CharField(max_length=50, blank=True, default="")

    heartbeat_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    automatic_attempts = models.PositiveSmallIntegerField(
        default=0,
        validators=[MaxValueValidator(MAX_AUTOMATIC_RECOVERIES)],
    )

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "extracted_contents"
        indexes = [
            models.Index(
                fields=["status", "updated_at"],
                name="extracted_status_updated_idx",
            ),
            models.Index(
                fields=["status", "heartbeat_at"],
                name="extracted_status_heartbeat_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(
                        status="ready",
                        content__gt="",
                        indexed_at__isnull=False,
                        error_code="",
                    )
                    | models.Q(
                        status="failed",
                        content="",
                        indexed_at__isnull=True,
                        error_code__gt="",
                    )
                    | models.Q(
                        status__in=["pending", "processing"],
                        content="",
                        indexed_at__isnull=True,
                        error_code="",
                    )
                ),
                name="extracted_content_status_consistency",
            ),
            models.CheckConstraint(
                condition=models.Q(
                    automatic_attempts__lte=MAX_AUTOMATIC_RECOVERIES
                ),
                name="extracted_automatic_attempts_max_three",
            ),
        ]

    def __str__(self):
        return (
            f"Extracted content for resource "
            f"#{self.resource_id} ({self.status})"
        )


class ResourceImportBatch(models.Model):
    """Store the result of a resource bulk-import request."""

    class Status(models.TextChoices):
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    id = models.AutoField(primary_key=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="resource_import_batches",
    )

    fingerprint = models.CharField(max_length=64)

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PROCESSING,
    )

    result = models.JSONField(
        default=dict,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "resource_import_batches"
        constraints = [
            models.UniqueConstraint(
                fields=["created_by", "fingerprint"],
                name="unique_resource_import_per_user",
            ),
        ]
        indexes = [
            models.Index(
                fields=["created_by", "created_at"],
                name="resource_import_user_date_idx",
            ),
        ]

    def __str__(self):
        return (
            f"Resource import #{self.pk} "
            f"by user #{self.created_by_id} ({self.status})"
        )
