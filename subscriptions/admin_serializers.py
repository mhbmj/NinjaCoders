from rest_framework import serializers

from .models import UserSubscription


class AdminSubscriptionSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()
    plan = serializers.SerializerMethodField()
    assigned_by = serializers.SerializerMethodField()
    status = serializers.CharField(source="effective_status", read_only=True)
    days_remaining = serializers.IntegerField(read_only=True)

    class Meta:
        model = UserSubscription
        fields = (
            "id",
            "user",
            "plan",
            "status",
            "start_date",
            "end_date",
            "days_remaining",
            "assigned_by",
        )
        read_only_fields = fields

    def get_user(self, obj):
        return {"id": obj.user_id, "username": obj.user.username}

    def get_plan(self, obj):
        return {"id": obj.plan_id, "title": obj.plan.title}

    def get_assigned_by(self, obj):
        if obj.assigned_by_id is None:
            return None
        return {"id": obj.assigned_by_id, "username": obj.assigned_by.username}