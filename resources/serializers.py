
from pathlib import Path

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import (
    DigitalResource,
    Author,
    Category,
    Publisher,
)
from .services import save_resource_file
from .validators import (
    validate_resource_file,
    validate_cover_image,
)


class AuthorDetailsField(serializers.PrimaryKeyRelatedField):
    """
    Accept an author ID on write and return author ID and name on read.
    """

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
        required=True,
    )

    file_path = serializers.FileField(write_only=True)

    file_type = serializers.CharField(read_only=True)
    file_hash = serializers.CharField(read_only=True)
    file_size = serializers.IntegerField(read_only=True)
    created_by = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = DigitalResource
        fields = [
            "id",
            "title",
            "publisher",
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
            "file_path",
            "cover_image",
            "file_type",
            "file_size",
            "file_hash",
            "status",
            "access_policy",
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

    def validate_file_path(self, uploaded_file):
        validate_resource_file(uploaded_file)
        return uploaded_file

    def validate_cover_image(self, uploaded_image):
        return validate_cover_image(uploaded_image)

    def create(self, validated_data):
        authors = validated_data.pop("authors", [])
        translators = validated_data.pop("translators", [])
        uploaded_file = validated_data.pop("file_path")

        file_type = Path(uploaded_file.name).suffix.lower().lstrip(".")

        resource = DigitalResource(
            **validated_data,
            file_type=file_type,
            created_by=self.context["request"].user,
        )

        saved_file_name = None

        def cleanup_uploaded_files():
            if saved_file_name:
                resource.file_path.storage.delete(saved_file_name)

            cover_image = resource.cover_image

            if (
                cover_image
                and cover_image.name
                and cover_image._committed
            ):
                cover_image.storage.delete(cover_image.name)

        try:
            with transaction.atomic():
                try:
                    save_resource_file(resource, uploaded_file)
                except DjangoValidationError as exc:
                    raise serializers.ValidationError({"file_path": exc.messages}) from exc

                saved_file_name = resource.file_path.name

                resource.save()
                resource.authors.set(authors)
                resource.translators.set(translators)

        except IntegrityError:
            cleanup_uploaded_files()

            if DigitalResource.objects.filter(
                file_hash=resource.file_hash
            ).exists():
                raise serializers.ValidationError({
                    "file_path": "This file has already been uploaded."
                })

            raise

        except Exception:
            cleanup_uploaded_files()
            raise

        return resource
