from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.cache import add_never_cache_headers
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminUser
from audit.models import record_action
from resources.models import Collection

from .models import PlanCollection, SubscriptionPlan


class CoverageSerializer(serializers.Serializer):
    collection_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2**63 - 1))
    previous_collection_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2**63 - 1))

    def validate(self, attrs):
        for field, ids in attrs.items():
            if len(ids) != len(set(ids)):
                raise serializers.ValidationError({field: "شناسهٔ مجموعه تکراری است."})
        return attrs


def current_ids(plan):
    return list(PlanCollection.objects.filter(plan=plan).order_by("collection_id").values_list("collection_id", flat=True))


def coverage_response(plan, ids):
    response = Response({"plan_id": plan.pk, "collection_ids": ids})
    add_never_cache_headers(response)
    return response


class PlanCoverageView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request, pk):
        plan = get_object_or_404(SubscriptionPlan, pk=pk)
        return coverage_response(plan, current_ids(plan))

    @transaction.atomic
    def put(self, request, pk):
        serializer = CoverageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        plan = get_object_or_404(SubscriptionPlan.objects.select_for_update(), pk=pk)
        current = current_ids(plan)
        requested = sorted(serializer.validated_data["collection_ids"])
        if current == requested:
            return coverage_response(plan, current)
        if current != sorted(serializer.validated_data["previous_collection_ids"]):
            return Response({"code": "coverage_changed", "detail": "پوشش طرح تغییر کرده است. دوباره دریافت کنید."}, status=409)

        # Lock selected collections until the new links and the audit record are committed.
        found = list(Collection.objects.select_for_update().filter(pk__in=requested).order_by("pk")
                     .values_list("pk", flat=True))
        if found != requested:
            return Response({"code": "invalid_collection", "detail": "یک یا چند مجموعه معتبر نیستند."}, status=400)
        plan.collections.set(requested)
        record_action(request.user, "subscription_plan.coverage_changed", plan)
        return coverage_response(plan, requested)
