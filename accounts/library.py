from collections import defaultdict

from django.db.models import Count, Q
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from access.services import DOWNLOAD, ONLINE_READ, active_personal_permissions, personal_library_resources
from resources.catalog import search
from resources.models import DigitalResource
from subscriptions.services import get_current_subscription


class LibraryQuery(serializers.Serializer):
    page = serializers.IntegerField(min_value=1, max_value=2147483647, default=1)
    access = serializers.ChoiceField(choices=("all", ONLINE_READ, DOWNLOAD), default="all")
    search = serializers.CharField(allow_blank=True, max_length=255, default="")


def subscription_summary(user):
    subscription = get_current_subscription(user)
    if not subscription:
        return None
    status = subscription.effective_status
    if not subscription.plan.is_active and status in ("active", "scheduled"):
        status = "disabled"
    return {
        "title": subscription.plan.title,
        "status": status,
        "start_date": subscription.start_date,
        "end_date": subscription.end_date,
        "days_remaining": subscription.days_remaining if status == "active" else 0,
    }


def page_grants(user, books, subscription):
    """Describe assignments on this visible page without exposing group or recipient IDs."""
    grants = defaultdict(list)
    ids = [book.pk for book in books]
    matches = active_personal_permissions(user).filter(
        Q(resource_id__in=ids) | Q(collection__resources__pk__in=ids)
    ).values(
        "resource_id", "collection__resources__pk", "group_id", "permission_type", "start_date", "end_date",
    )
    for grant in matches:
        book_id = grant["resource_id"] or grant["collection__resources__pk"]
        grants[book_id].append({
            "operations": [grant["permission_type"]],
            "source": "group" if grant["group_id"] else "direct",
            "scope": "resource" if grant["resource_id"] else "collection",
            "start_date": grant["start_date"],
            "end_date": grant["end_date"],
        })
    if subscription and subscription["status"] == "active":
        for book in books:
            if book.via_plan:
                grants[book.pk].append({
                    "operations": [ONLINE_READ, DOWNLOAD],
                    "source": "subscription",
                    "scope": "collection",
                    "start_date": subscription["start_date"],
                    "end_date": subscription["end_date"],
                })
    return grants


def book_summary(book, grants):
    # Check storage only for the current page. Permissions and file availability
    # are independent, and the reader and download endpoints recheck both.
    try:
        available = book.file_path.size > 0
    except (OSError, ValueError):
        available = False
    return {
        "id": book.pk,
        "title": book.title,
        "authors": [author.name for author in book.authors.all()],
        "cover_image": book.cover_image.url if book.cover_image else None,
        "file_type": book.file_type,
        "via_plan": book.via_plan,
        "grants": grants,
        "online_read": book.online_read,
        "download": book.download,
        "file_available": available,
    }


@method_decorator(never_cache, name="dispatch")
class LibrarySummaryView(APIView):
    permission_classes = [IsAuthenticated]
    page_size = 6

    def get(self, request):
        query = LibraryQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        published = DigitalResource.objects.filter(
            status=DigitalResource.Status.PUBLISHED, file_type__in=DigitalResource.FileType.values,
            file_path__isnull=False,
        ).exclude(file_path="")
        books = personal_library_resources(request.user, published)
        counts = books.aggregate(
            total=Count("pk"),
            readable=Count("pk", filter=Q(online_read=True)),
            downloadable=Count("pk", filter=Q(download=True)),
        )
        totals = {"all": counts["total"], "online_read": counts["readable"], "download": counts["downloadable"]}
        access = params["access"]
        if access != "all":
            books = books.filter(**{access: True})
        if params["search"]:
            books = search(books, params["search"], request.user)
        matched = books.count() if params["search"] else totals[access]
        pages = max(1, (matched + self.page_size - 1) // self.page_size)
        page = min(params["page"], pages)
        start = (page - 1) * self.page_size
        rows = books.only("id", "title", "cover_image", "file_type", "file_path").prefetch_related(
            "authors"
        ).order_by("-created_at", "-pk")[start:start + self.page_size]
        subscription = subscription_summary(request.user)
        grants = page_grants(request.user, rows, subscription)
        return Response({
            "server_time": timezone.now(),
            "counts": totals,
            "subscription": subscription,
            "page": page, "pages": pages, "matched": matched,
            "results": [book_summary(book, grants[book.pk]) for book in rows],
        })
