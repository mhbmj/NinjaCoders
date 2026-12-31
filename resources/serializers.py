
import json
from copy import copy

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction

from rest_framework import serializers

from .models import (
    DigitalResource,
    Collection,
    Tag,
    Author,
    Category,
    Publisher,
)
from .services import save_resource_file
from .similarity import check_similarity
from .extraction_services import schedule_extraction
from .validators import (
    validate_resource_file,
    validate_cover_image,
)


class StrictStringField(serializers.CharField):
    """Accept strings only, without converting numbers or other values."""

    def to_internal_value(self, data):
        if not isinstance(data, str):
            raise serializers.ValidationError(
                "Each keyword must be a string."
            )

        return super().to_internal_value(data)


class KeywordsField(serializers.ListField):
    """Accept a list of strings, including JSON arrays in multipart requests."""

    default_error_messages = {
        "invalid_json": "Enter a valid JSON array of strings.",
    }

    def __init__(self, **kwargs):
        kwargs.setdefault(
            "child",
            StrictStringField(
                allow_blank=True,
                trim_whitespace=True,
            ),
        )
        super().__init__(**kwargs)

    def get_value(self, dictionary):
        # Multipart requests use QueryDict. Their keywords value is
        # a JSON-encoded string, so decode it before ListField validation.
        if hasattr(dictionary, "getlist"):
            data = dictionary.get(
                self.field_name,
                serializers.empty,
            )

            if data is serializers.empty:
                return data

            if isinstance(data, str):
                try:
                    decoded = json.loads(data)
                except (TypeError, ValueError):
                    return data

                return decoded

            return data

        # Regular JSON requests must provide an actual array.
        return super().get_value(dictionary)

    def to_internal_value(self, data):
        keywords = super().to_internal_value(data)

        unique_keywords = []
        seen = set()

        for keyword in keywords:
            keyword = keyword.strip()

            if not keyword:
                continue

            normalized_keyword = keyword.casefold()

            if normalized_keyword in seen:
                continue

            seen.add(normalized_keyword)
            unique_keywords.append(keyword)

        return unique_keywords


class AuthorDetailsField(serializers.PrimaryKeyRelatedField):
    """Accept an author ID on write and return ID and name on read."""

    def to_representation(self, value):
        return {
            "id": value.pk,
            "name": value.name,
        }


class CategoryListSerializer(serializers.ModelSerializer):
    title = serializers.CharField(source="name", read_only=True)

    class Meta:
        model = Category
        fields = ["id", "title", "name"]


class AuthorListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Author
        fields = ["id", "name"]


class PublisherListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Publisher
        fields = ["id", "name"]


class ResourceSerializer(serializers.ModelSerializer):
    is_favorite = serializers.BooleanField(read_only=True)
    confirm_similar = serializers.BooleanField(write_only=True, required=False)
    publisher_name = serializers.CharField(source="publisher.name", read_only=True, default=None)
    category_name = serializers.CharField(source="category.name", read_only=True, default=None)
    effective_access_policy = serializers.ReadOnlyField()

    tags = serializers.PrimaryKeyRelatedField(
        queryset=Tag.objects.all(),
        many=True,
        required=False,
    )

    collections = serializers.PrimaryKeyRelatedField(
        queryset=Collection.objects.all(),
        many=True,
        required=False,
    )

    summary = serializers.CharField(
        required=False,
        allow_blank=True,
    )

    keywords = KeywordsField(
        required=False,
    )

    authors = AuthorDetailsField(
        queryset=Author.objects.filter(is_author=True),
        many=True,
        required=False,
    )

    translators = AuthorDetailsField(
        queryset=Author.objects.filter(is_translator=True),
        many=True,
        required=False,
    )

    language = serializers.CharField(
        max_length=10,
        # Keep omitted draft metadata incomplete instead of assuming the model's "fa".
        default=serializers.CreateOnlyDefault(""),
        allow_blank=True,
    )

    title = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
    )

    file_path = serializers.FileField(
        write_only=True,
        required=False,
        allow_null=True,
    )

    cover_image = serializers.ImageField(
        required=False,
        allow_null=True,
    )

    status = serializers.ChoiceField(
        choices=DigitalResource.Status.choices,
        required=False,
    )

    version = serializers.IntegerField(read_only=True)
    file_type = serializers.CharField(read_only=True)
    file_hash = serializers.CharField(read_only=True)
    file_size = serializers.IntegerField(read_only=True)
    created_by = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = DigitalResource
        fields = [
            "id",
            "is_favorite",
            "confirm_similar",
            "title",
            "publisher",
            "publisher_name",
            "category_name",
            "effective_access_policy",
            "tags",
            "collections",
            "category",
            "authors",
            "translators",
            "page_count",
            "original_language",
            "publication_year",
            "calendar_type",
            "language",
            "isbn",
            "description",
            "summary",
            "keywords",
            "file_path",
            "cover_image",
            "file_type",
            "file_size",
            "file_hash",
            "status",
            "access_policy",
            "version",
            "created_by",
            "created_at",
        ]

        read_only_fields = [
            "id",
            "file_type",
            "file_size",
            "file_hash",
            "created_by",
            "created_at",
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)

        request = self.context.get("request")
        user = getattr(request, "user", None)

        if not (
            getattr(user, "is_superuser", False)
            or getattr(user, "role", None) in ("ADMIN", "LIBRARIAN")
        ):
            data["collections"] = [
                collection.pk
                for collection in instance.collections.all()
                if not collection.is_confidential
            ]

        if self.context.get("include_processing"):
            from .processing_views import processing_payload

            data["processing"] = processing_payload(instance, getattr(instance, "extracted_content", None))
        return data

    def to_internal_value(self, data):
        # A multipart PATCH uses one empty value to clear a multi-select.
        if hasattr(data, "getlist"):
            # Keep large uploads as file handles instead of deep-copying them.
            data = copy(data)

            for key in ("tags", "collections", "authors", "translators"):
                if data.getlist(key) == [""]:
                    data.setlist(key, [])

        return super().to_internal_value(data)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._uploaded_files_to_cleanup = []

    @staticmethod
    def _cleanup_file(storage, name):
        if storage and name:
            try:
                storage.delete(name)
            except (OSError, ValueError):
                pass

    def _remember_uploaded_file(self, storage, name):
        if not storage or not name:
            return

        item = (storage, name)

        if item not in self._uploaded_files_to_cleanup:
            self._uploaded_files_to_cleanup.append(item)

    def cleanup_uploaded_files(self):
        """
        Delete files created by this serializer operation.

        Called by the view if the outer database transaction fails,
        including when audit logging raises an exception.
        """
        files = self._uploaded_files_to_cleanup
        self._uploaded_files_to_cleanup = []

        for storage, name in files:
            self._cleanup_file(storage, name)

    @staticmethod
    def _get_file_name(field_file):
        if field_file and field_file.name:
            return field_file.name

        return None

    @staticmethod
    def get_committed_cover_name(resource):
        cover = resource.cover_image

        if (
            cover
            and cover.name
            and getattr(cover, "_committed", False)
        ):
            return cover.name

        return None

    @staticmethod
    def _metadata_errors(resource, changes):
        """Check the resulting metadata, preserving fields omitted on edit."""
        title = changes.get("title", resource.title)
        language = changes.get("language", resource.language)
        policy = changes.get("access_policy", resource.access_policy)
        errors = {}

        if not title or not title.strip():
            errors["title"] = ["Title is required."]

        if changes.get("category", resource.category_id) is None:
            errors["category"] = ["Category is required."]

        if not language or not language.strip():
            errors["language"] = ["Language is required."]

        if not policy:
            errors["access_policy"] = ["Access policy is required."]
        elif policy == DigitalResource.AccessPolicy.INHERIT:
            groups = changes.get("collections")
            if not (groups if groups is not None else resource.collections.exists()):
                errors["collections"] = ["برای ارث‌بری دسترسی، حداقل یک مجموعه انتخاب کنید."]

        return errors

    @staticmethod
    def _calendar_errors(instance, changes):
        year = changes.get("publication_year", getattr(instance, "publication_year", None))
        calendar = changes.get("calendar_type", getattr(instance, "calendar_type", None))
        if year is not None and calendar not in DigitalResource.Calendar.values:
            return {"calendar_type": ["نوع تقویم سال انتشار را انتخاب کنید."]}
        return {}

    @classmethod
    def publication_errors(cls, resource):
        """Validate both direct publication and publication of a saved draft."""
        errors = cls._metadata_errors(resource, {})
        errors.update(cls._calendar_errors(resource, {}))

        if not resource.file_path or not resource.file_path.name:
            errors["file_path"] = ["A resource file is required."]
        else:
            try:
                if not resource.file_path.storage.exists(
                    resource.file_path.name
                ):
                    errors["file_path"] = [
                        "The resource file does not exist in storage."
                    ]
            except (OSError, ValueError):
                errors["file_path"] = [
                    "The resource file could not be accessed."
                ]

        if not resource.file_type:
            errors["file_type"] = ["File type is required."]

        if resource.file_size is None:
            errors["file_size"] = ["File size is required."]

        if not resource.file_hash:
            errors["file_hash"] = ["File hash is required."]

        return errors

    def validate_file_path(self, uploaded_file):
        if uploaded_file is not None:
            validate_resource_file(uploaded_file)

        return uploaded_file

    def validate_cover_image(self, uploaded_image):
        return validate_cover_image(uploaded_image)

    def validate(self, attrs):
        instance = self.instance
        errors = self._calendar_errors(instance, attrs)
        if errors:
            raise serializers.ValidationError(errors)

        if instance is None:
            requested_status = attrs.get(
                "status",
                DigitalResource.Status.DRAFT,
            )

            allowed_creation_statuses = {
                DigitalResource.Status.DRAFT,
                DigitalResource.Status.PUBLISHED,
            }

            if requested_status not in allowed_creation_statuses:
                raise serializers.ValidationError({
                    "status": [
                        "A resource can only be created as draft or published."
                    ]
                })

            return attrs

        if "status" in attrs:
            raise serializers.ValidationError({
                "status": [
                    "Use the publish endpoint to change resource status."
                ]
            })

        if instance.status == DigitalResource.Status.PUBLISHED:
            errors = self._metadata_errors(instance, attrs)
            if errors:
                raise serializers.ValidationError(errors)

        return attrs

    def create(self, validated_data):
        check_similarity(validated_data)
        validated_data.pop("confirm_similar", None)
        tags = validated_data.pop("tags", [])
        collections = validated_data.pop("collections", [])
        authors = validated_data.pop("authors", [])
        translators = validated_data.pop("translators", [])
        uploaded_file = validated_data.pop("file_path", None)

        requested_status = validated_data.pop(
            "status",
            DigitalResource.Status.DRAFT,
        )

        resource = DigitalResource(
            **validated_data,
            created_by=self.context["request"].user,
            status=DigitalResource.Status.DRAFT,
            version=1,
        )

        saved_file_name = None
        saved_cover_name = None

        file_storage = resource.file_path.storage
        cover_storage = resource.cover_image.storage

        try:
            with transaction.atomic():
                if uploaded_file is not None:
                    try:
                        saved_file_name = save_resource_file(
                            resource,
                            uploaded_file,
                        )
                    except DjangoValidationError as exc:
                        raise serializers.ValidationError({
                            "file_path": exc.messages,
                        }) from exc

                resource.save()

                saved_cover_name = self.get_committed_cover_name(
                    resource
                )

                resource.authors.set(authors)
                resource.translators.set(translators)
                resource.tags.set(tags)
                resource.collections.set(collections)

                if requested_status == DigitalResource.Status.PUBLISHED:
                    errors = self.publication_errors(resource)

                    if errors:
                        raise serializers.ValidationError({
                            "detail": "Resource cannot be published.",
                            "code": "resource_validation_failed",
                            "errors": errors,
                        })

                    resource.status = DigitalResource.Status.PUBLISHED
                    resource.save(update_fields=["status"])

                # Queue extraction only when a new file was uploaded.
                # The queue record is created in this transaction, so
                # it becomes visible only after the resource is committed.
                if saved_file_name:
                    schedule_extraction(resource.pk)

        except DjangoValidationError as exc:
            file_name = (
                saved_file_name
                or self._get_file_name(resource.file_path)
            )

            self._cleanup_file(file_storage, file_name)

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(resource)
                or self._get_file_name(resource.cover_image)
            )

            self._cleanup_file(cover_storage, cover_name)

            raise serializers.ValidationError({
                "file_path": exc.messages,
            }) from exc

        except IntegrityError as exc:
            file_name = (
                saved_file_name
                or self._get_file_name(resource.file_path)
            )

            self._cleanup_file(file_storage, file_name)

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(resource)
                or self._get_file_name(resource.cover_image)
            )

            self._cleanup_file(cover_storage, cover_name)

            if (
                resource.file_hash
                and DigitalResource.objects.filter(
                    file_hash=resource.file_hash
                ).exists()
            ):
                raise serializers.ValidationError({
                    "file_path": ["This file has already been uploaded."]
                }) from exc

            raise

        except Exception:
            file_name = (
                saved_file_name
                or self._get_file_name(resource.file_path)
            )

            self._cleanup_file(file_storage, file_name)

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(resource)
                or self._get_file_name(resource.cover_image)
            )

            self._cleanup_file(cover_storage, cover_name)

            raise

        # Remember the newly stored files until the outer view transaction
        # has successfully completed, including its audit logging.
        self._remember_uploaded_file(
            file_storage,
            saved_file_name or self._get_file_name(resource.file_path),
        )

        self._remember_uploaded_file(
            cover_storage,
            saved_cover_name or self.get_committed_cover_name(resource),
        )

        return resource

    def update(self, instance, validated_data):
        tags = validated_data.pop("tags", None)
        collections = validated_data.pop("collections", None)

        check_similarity(validated_data, instance=instance)
        validated_data.pop("confirm_similar", None)

        authors = validated_data.pop(
            "authors",
            serializers.empty,
        )

        translators = validated_data.pop(
            "translators",
            serializers.empty,
        )

        uploaded_file = validated_data.pop(
            "file_path",
            serializers.empty,
        )

        uploaded_cover = validated_data.pop(
            "cover_image",
            serializers.empty,
        )

        old_file_name = (
            instance.file_path.name
            if instance.file_path
            else None
        )

        old_cover_name = (
            instance.cover_image.name
            if instance.cover_image
            else None
        )

        file_storage = instance.file_path.storage
        cover_storage = instance.cover_image.storage

        saved_file_name = None
        saved_cover_name = None

        try:
            with transaction.atomic():
                for attribute, value in validated_data.items():
                    setattr(instance, attribute, value)

                if uploaded_cover is not serializers.empty:
                    instance.cover_image = uploaded_cover

                if (
                    uploaded_file is not serializers.empty
                    and uploaded_file is not None
                ):
                    try:
                        saved_file_name = save_resource_file(
                            instance,
                            uploaded_file,
                            exclude_resource_id=instance.pk,
                        )
                    except DjangoValidationError as exc:
                        raise serializers.ValidationError({
                            "file_path": exc.messages,
                        }) from exc

                if authors is not serializers.empty:
                    instance.authors.set(authors)

                if translators is not serializers.empty:
                    instance.translators.set(translators)

                if tags is not None:
                    instance.tags.set(tags)

                if collections is not None:
                    instance.collections.set(collections)

                instance.version += 1
                instance.save()

                saved_cover_name = self.get_committed_cover_name(
                    instance
                )

                # A replacement file starts a fresh extraction attempt.
                # Metadata-only edits do not trigger another extraction.
                if saved_file_name:
                    schedule_extraction(instance.pk)

                if (
                    saved_file_name
                    and old_file_name
                    and old_file_name != saved_file_name
                ):
                    transaction.on_commit(
                        lambda storage=file_storage, name=old_file_name:
                            self._cleanup_file(storage, name)
                    )

                if (
                    uploaded_cover is not serializers.empty
                    and old_cover_name
                    and old_cover_name != saved_cover_name
                ):
                    transaction.on_commit(
                        lambda storage=cover_storage, name=old_cover_name:
                            self._cleanup_file(storage, name)
                    )

        except DjangoValidationError as exc:
            file_name = (
                saved_file_name
                or self._get_file_name(instance.file_path)
            )

            if file_name and file_name != old_file_name:
                self._cleanup_file(file_storage, file_name)

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(instance)
                or self._get_file_name(instance.cover_image)
            )

            if cover_name and cover_name != old_cover_name:
                self._cleanup_file(cover_storage, cover_name)

            raise serializers.ValidationError({
                "file_path": exc.messages,
            }) from exc

        except IntegrityError as exc:
            file_name = (
                saved_file_name
                or self._get_file_name(instance.file_path)
            )

            if file_name and file_name != old_file_name:
                self._cleanup_file(file_storage, file_name)

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(instance)
                or self._get_file_name(instance.cover_image)
            )

            if cover_name and cover_name != old_cover_name:
                self._cleanup_file(cover_storage, cover_name)

            if (
                instance.file_hash
                and DigitalResource.objects.filter(
                    file_hash=instance.file_hash
                ).exclude(pk=instance.pk).exists()
            ):
                raise serializers.ValidationError({
                    "file_path": ["This file has already been uploaded."]
                }) from exc

            raise

        except Exception:
            file_name = (
                saved_file_name
                or self._get_file_name(instance.file_path)
            )

            if file_name and file_name != old_file_name:
                self._cleanup_file(file_storage, file_name)

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(instance)
                or self._get_file_name(instance.cover_image)
            )

            if cover_name and cover_name != old_cover_name:
                self._cleanup_file(cover_storage, cover_name)

            raise

        # Only the new files are tracked. Old files are deleted by on_commit
        # after the outer transaction, including audit logging, succeeds.
        if saved_file_name and saved_file_name != old_file_name:
            self._remember_uploaded_file(
                file_storage,
                saved_file_name,
            )

        if (
            saved_cover_name
            and saved_cover_name != old_cover_name
        ):
            self._remember_uploaded_file(
                cover_storage,
                saved_cover_name,
            )

        return instance
