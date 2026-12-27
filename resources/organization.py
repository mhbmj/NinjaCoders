"""Catalog lookups and librarian management of tags and collections."""
from django.db import transaction
from django.db.models import F
from rest_framework import serializers, viewsets
from rest_framework.permissions import SAFE_METHODS
from rest_framework.routers import SimpleRouter

from .models import Collection, DigitalResource, Tag
from .views import CanManageResources, can_manage_resources, get_accessible_resource_queryset


class MembershipSerializer(serializers.ModelSerializer):
    resource_ids = serializers.PrimaryKeyRelatedField(
        source="resources", many=True, required=False, queryset=DigitalResource.objects.all(),
    )

    def get_fields(self):
        fields = super().get_fields()
        view = self.context["view"]
        if view.action == "list" or not can_manage_resources(view.request.user):
            fields.pop("resource_ids")
        return fields


class TagSerializer(MembershipSerializer):
    class Meta:
        model = Tag
        fields = ["id", "title", "slug", "resource_ids"]


class CollectionSerializer(MembershipSerializer):
    class Meta:
        model = Collection
        fields = ["id", "title", "description", "is_confidential", "resource_ids"]


class MembershipViewSet(viewsets.ModelViewSet):
    def get_permissions(self):
        return [] if self.request.method in SAFE_METHODS else [CanManageResources()]

    def get_queryset(self):
        rows = super().get_queryset()
        user = self.request.user
        if can_manage_resources(user):
            return rows.select_for_update() if self.request.method not in SAFE_METHODS else rows
        if rows.model is Collection:
            rows = rows.filter(is_confidential=False)
        visible = get_accessible_resource_queryset(user)
        return rows.filter(resources__in=visible).distinct()

    @transaction.atomic
    def create(self, *args, **kwargs):
        return super().create(*args, **kwargs)

    @transaction.atomic
    def update(self, *args, **kwargs):
        return super().update(*args, **kwargs)

    @transaction.atomic
    def destroy(self, *args, **kwargs):
        return super().destroy(*args, **kwargs)

    def sync(self, instance, members):
        current = set(instance.resources.values_list("pk", flat=True))
        selected = {row.pk for row in members}
        changed = current ^ selected
        resources = DigitalResource.objects.select_for_update().filter(pk__in=changed).order_by("pk")
        for resource in resources:
            if (isinstance(instance, Collection) and resource.pk in current
                    and resource.status == "published" and resource.access_policy == "inherit"
                    and not resource.collections.exclude(pk=instance.pk).exists()):
                raise serializers.ValidationError({
                    "resource_ids": "آخرین مجموعهٔ منبع منتشرشده با دسترسی ارثی را نمی‌توان حذف کرد."
                })
        instance.resources.set(members)
        DigitalResource.objects.filter(pk__in=changed).update(version=F("version") + 1)

    def perform_create(self, serializer):
        members = serializer.validated_data.pop("resources", [])
        extra = {"created_by": self.request.user} if self.queryset.model is Collection else {}
        self.sync(serializer.save(**extra), members)

    def perform_update(self, serializer):
        members = serializer.validated_data.pop("resources", None)
        instance = serializer.save()
        if members is not None:
            self.sync(instance, members)

    def perform_destroy(self, instance):
        self.sync(instance, [])
        instance.delete()


class TagViewSet(MembershipViewSet):
    queryset = Tag.objects.all()
    serializer_class = TagSerializer


class CollectionViewSet(MembershipViewSet):
    queryset = Collection.objects.all()
    serializer_class = CollectionSerializer


router = SimpleRouter()
router.register("tags", TagViewSet)
router.register("collections", CollectionViewSet)
