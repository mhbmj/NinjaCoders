from django.utils import timezone
from rest_framework import serializers

from .models import CustomPermission


class PermissionGrantSerializer(serializers.Serializer):
    """ورودی اعطای مجوز. دقیقاً یکی از user_id یا group_id لازم است."""

    user_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    group_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    resource_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    collection_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    permission_type = serializers.ChoiceField(choices=CustomPermission.PermissionType.choices, required=False)
    permission_types = serializers.ListField(
        child=serializers.ChoiceField(choices=CustomPermission.PermissionType.choices),
        required=False,
        allow_empty=False,
        max_length=len(CustomPermission.PermissionType),
    )
    start_date = serializers.DateTimeField(required=False)
    end_date = serializers.DateTimeField(required=False, allow_null=True)

    def validate(self, attrs):
        if ("permission_type" in attrs) == ("permission_types" in attrs):
            raise serializers.ValidationError({"permission_type": "نوع مجوز را به یک شکل ارسال کنید."})
        if "permission_types" in attrs and len(set(attrs["permission_types"])) != len(attrs["permission_types"]):
            raise serializers.ValidationError({"permission_types": "نوع مجوز تکراری است."})

        has_user = attrs.get("user_id") is not None
        has_group = attrs.get("group_id") is not None
        if has_user == has_group:
            raise serializers.ValidationError(
                "دقیقاً یکی از user_id یا group_id باید ارسال شود."
            )

        if (attrs.get("resource_id") is None) == (attrs.get("collection_id") is None):
            raise serializers.ValidationError(
                "دقیقاً یکی از resource_id یا collection_id باید ارسال شود."
            )

        start = attrs.get("start_date") or timezone.now()
        end = attrs.get("end_date")
        if end is not None and end <= start:
            raise serializers.ValidationError(
                {"end_date": ["تاریخ پایان باید بعد از تاریخ شروع باشد."]}
            )

        attrs["start_date"] = start
        attrs["end_date"] = end
        return attrs


class AdminPermissionSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()
    group = serializers.SerializerMethodField()
    resource = serializers.SerializerMethodField()
    collection = serializers.SerializerMethodField()
    granted_by = serializers.SerializerMethodField()
    revoked_by = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()

    class Meta:
        model = CustomPermission
        fields = (
            "id",
            "user",
            "group",
            "resource",
            "collection",
            "permission_type",
            "start_date",
            "end_date",
            "is_active",
            "revoked_at",
            "revoked_by",
            "status",
            "granted_by",
            "created_at",
        )
        read_only_fields = fields

    def get_user(self, obj):
        if obj.user_id is None:
            return None
        return {"id": obj.user_id, "username": obj.user.username}

    def get_group(self, obj):
        if obj.group_id is None:
            return None
        return {"id": obj.group_id, "name": obj.group.name}

    def get_resource(self, obj):
        if obj.resource_id is None:
            return None
        return {"id": obj.resource_id, "title": obj.resource.title}

    def get_collection(self, obj):
        if obj.collection_id is None:
            return None
        return {"id": obj.collection_id, "title": obj.collection.title}

    def get_granted_by(self, obj):
        if obj.granted_by_id is None:
            return None
        return {"id": obj.granted_by_id, "username": obj.granted_by.username}

    def get_revoked_by(self, obj):
        return self.context.get("revokers", {}).get(obj.pk)

    def get_status(self, obj):
        """وضعیت واقعی بر اساس زمان سرور: revoked / expired / scheduled / active."""
        now = timezone.now()
        if not obj.is_active or obj.revoked_at is not None:
            return "revoked"
        if obj.end_date is not None and obj.end_date <= now:
            return "expired"
        if obj.start_date > now:
            return "scheduled"
        return "active"
