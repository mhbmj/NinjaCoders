
from pathlib import Path

from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import DigitalResource, Author
from .services import save_resource_file
from .validators import validate_resource_file


class ResourceSerializer(serializers.ModelSerializer):

    authors = serializers.PrimaryKeyRelatedField(
        queryset=Author.objects.all(),
        many=True
    )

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
            "publication_year",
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
            "file_size",
            "file_hash",
            "created_by",
            "created_at",
        ]

    def validate_file_path(self, uploaded_file):
        validate_resource_file(uploaded_file)
        return uploaded_file

    def validate(self, attrs):
        uploaded_file = attrs.get("file_path")
        file_type = attrs.get("file_type")

        if uploaded_file and file_type:
            extension = Path(uploaded_file.name).suffix.lower()

            if extension != f".{file_type}":
                raise serializers.ValidationError({
                    "file_type": "File type does not match the uploaded file."
                })

        return attrs

    def create(self, validated_data):
        authors = validated_data.pop("authors")
        uploaded_file = validated_data.pop("file_path")

        resource = DigitalResource(
            **validated_data,
            created_by=self.context["request"].user
        )

        saved_file_name = None

        try:
            with transaction.atomic():
                # Validate, hash, check duplicates, and save the file.
                save_resource_file(resource, uploaded_file)

                saved_file_name = resource.file_path.name

                # Save the resource record in the database.
                resource.save()

                # Save the resource-author relationships.
                resource.authors.set(authors)

        except IntegrityError:
            # Remove the uploaded file if database saving failed.
            if saved_file_name:
                resource.file_path.storage.delete(saved_file_name)

            # Check whether the failure was caused by a duplicate file.
            if DigitalResource.objects.filter(
                file_hash=resource.file_hash
            ).exists():
                raise serializers.ValidationError({
                    "file_path": "This file has already been uploaded."
                })

            raise

        except Exception:
            # Prevent orphaned files if another error occurs.
            if saved_file_name:
                resource.file_path.storage.delete(saved_file_name)

            raise

        return resource
