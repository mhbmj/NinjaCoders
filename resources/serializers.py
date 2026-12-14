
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
        queryset=Author.objects.all(),
        many=True,
        required=False,
    )

    language = serializers.CharField(
        max_length=10,
        required=False,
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

    file_type = serializers.CharField(read_only=True)
    file_hash = serializers.CharField(read_only=True)
    file_size = serializers.IntegerField(read_only=True)
    created_by = serializers.PrimaryKeyRelatedField(read_only=True)
    status = serializers.CharField(read_only=True)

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
            "file_type",
            "file_size",
            "file_hash",
            "status",
            "created_by",
            "created_at",
        ]

    @staticmethod
    def delete_storage_file(storage, name):
        if name:
            storage.delete(name)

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

    def validate_file_path(self, uploaded_file):
        if uploaded_file is not None:
            validate_resource_file(uploaded_file)

        return uploaded_file

    def validate_cover_image(self, uploaded_image):
        return validate_cover_image(uploaded_image)

    def create(self, validated_data):
        authors = validated_data.pop("authors", [])
        uploaded_file = validated_data.pop("file_path", None)

        resource = DigitalResource(
            **validated_data,
            created_by=self.context["request"].user,
            status=DigitalResource.Status.DRAFT,
        )

        saved_file_name = None
        saved_cover_name = None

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

        except DjangoValidationError as exc:
            if saved_file_name:
                self.delete_storage_file(
                    resource.file_path.storage,
                    saved_file_name,
                )

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(resource)
            )

            if cover_name:
                self.delete_storage_file(
                    resource.cover_image.storage,
                    cover_name,
                )

            raise serializers.ValidationError({
                "file_path": exc.messages,
            })

        except IntegrityError:
            if saved_file_name:
                self.delete_storage_file(
                    resource.file_path.storage,
                    saved_file_name,
                )

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(resource)
            )

            if cover_name:
                self.delete_storage_file(
                    resource.cover_image.storage,
                    cover_name,
                )

            if (
                resource.file_hash
                and DigitalResource.objects.filter(
                    file_hash=resource.file_hash
                ).exists()
            ):
                raise serializers.ValidationError({
                    "file_path": "This file has already been uploaded."
                })

            raise

        except Exception:
            if saved_file_name:
                self.delete_storage_file(
                    resource.file_path.storage,
                    saved_file_name,
                )

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(resource)
            )

            if cover_name:
                self.delete_storage_file(
                    resource.cover_image.storage,
                    cover_name,
                )

            raise

        return resource

    def update(self, instance, validated_data):
        authors = validated_data.pop(
            "authors",
            serializers.empty,
        )

        uploaded_file = validated_data.pop(
            "file_path",
            None,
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

        old_file_storage = instance.file_path.storage
        old_cover_storage = instance.cover_image.storage

        saved_file_name = None
        saved_cover_name = None

        try:
            with transaction.atomic():
                for attribute, value in validated_data.items():
                    setattr(instance, attribute, value)

                if uploaded_cover is not serializers.empty:
                    instance.cover_image = uploaded_cover

                if uploaded_file is not None:
                    saved_file_name = save_resource_file(
                        instance,
                        uploaded_file,
                        exclude_resource_id=instance.pk,
                    )

                instance.save()

                saved_cover_name = self.get_committed_cover_name(
                    instance
                )

                if authors is not serializers.empty:
                    instance.authors.set(authors)

                if (
                    saved_file_name
                    and old_file_name
                    and old_file_name != saved_file_name
                ):
                    transaction.on_commit(
                        lambda: self.delete_storage_file(
                            old_file_storage,
                            old_file_name,
                        )
                    )

                if (
                    uploaded_cover is not serializers.empty
                    and saved_cover_name
                    and old_cover_name
                    and old_cover_name != saved_cover_name
                ):
                    transaction.on_commit(
                        lambda: self.delete_storage_file(
                            old_cover_storage,
                            old_cover_name,
                        )
                    )

        except DjangoValidationError as exc:
            if saved_file_name:
                self.delete_storage_file(
                    instance.file_path.storage,
                    saved_file_name,
                )

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(instance)
            )

            if (
                cover_name
                and cover_name != old_cover_name
            ):
                self.delete_storage_file(
                    instance.cover_image.storage,
                    cover_name,
                )

            raise serializers.ValidationError({
                "file_path": exc.messages,
            })

        except IntegrityError:
            if saved_file_name:
                self.delete_storage_file(
                    instance.file_path.storage,
                    saved_file_name,
                )

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(instance)
            )

            if (
                cover_name
                and cover_name != old_cover_name
            ):
                self.delete_storage_file(
                    instance.cover_image.storage,
                    cover_name,
                )

            if (
                instance.file_hash
                and DigitalResource.objects.filter(
                    file_hash=instance.file_hash
                ).exclude(pk=instance.pk).exists()
            ):
                raise serializers.ValidationError({
                    "file_path": "This file has already been uploaded."
                })

            raise

        except Exception:
            if saved_file_name:
                self.delete_storage_file(
                    instance.file_path.storage,
                    saved_file_name,
                )

            cover_name = (
                saved_cover_name
                or self.get_committed_cover_name(instance)
            )

            if (
                cover_name
                and cover_name != old_cover_name
            ):
                self.delete_storage_file(
                    instance.cover_image.storage,
                    cover_name,
                )

            raise

        return instance
