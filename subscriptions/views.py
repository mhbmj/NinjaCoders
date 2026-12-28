from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import SubscriptionPlan
from .serializers import PlanSerializer, SubscriptionSerializer
from .services import get_current_subscription


class PlanListView(APIView):
    # عمومی است؛ توکن اشتباه یا قدیمی نباید جلوی دیدن طرح‌ها را بگیرد
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        plans = SubscriptionPlan.objects.filter(is_active=True)
        return Response({"results": PlanSerializer(plans, many=True).data})


class MySubscriptionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        subscription = get_current_subscription(request.user)
        if subscription is None:
            return Response({"has_subscription": False, "subscription": None})
        return Response(
            {
                "has_subscription": True,
                "subscription": SubscriptionSerializer(subscription).data,
            }
        )