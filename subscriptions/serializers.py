from rest_framework import serializers

from .models import SubscriptionPlan, UserSubscription


class PlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = ("id", "title", "duration_days", "price", "download_limit", "is_active")
        read_only_fields = fields


class PlanBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = ("id", "title", "duration_days", "download_limit")
        read_only_fields = fields


class SubscriptionSerializer(serializers.ModelSerializer):
    plan = PlanBriefSerializer(read_only=True)
    status = serializers.CharField(source="effective_status", read_only=True)
    days_remaining = serializers.IntegerField(read_only=True)

    class Meta:
        model = UserSubscription
        fields = ("id", "plan", "status", "start_date", "end_date", "days_remaining")
        read_only_fields = fields