from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from access.services import VIEW_METADATA, accessible_resources
from resources.catalog import search
from resources.models import DigitalResource
from .models import Favorite


def visible_books(user):
    published = DigitalResource.objects.filter(status=DigitalResource.Status.PUBLISHED)
    return accessible_resources(user, published, VIEW_METADATA)


class FavoriteQuery(serializers.Serializer):
    page = serializers.IntegerField(min_value=1, max_value=2147483647, default=1)
    search = serializers.CharField(allow_blank=True, max_length=255, default="")


@method_decorator(never_cache, name="dispatch")
class FavoriteListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = FavoriteQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        # Re-evaluate visibility before counting, even when a grant was valid at save time.
        visible = visible_books(request.user)
        if params["search"]:
            visible = search(visible, params["search"], request.user)
        saved = Favorite.objects.filter(
            user=request.user, resource_id__in=visible.values("pk"),
        ).select_related("resource").prefetch_related("resource__authors").order_by("-created_at", "-pk")
        page = Paginator(saved, 9).get_page(params["page"])
        results = []
        for item in page:
            book = item.resource
            results.append({
                "id": book.pk, "title": book.title, "status": book.status, "file_type": book.file_type,
                "publication_year": book.publication_year,
                "authors": [{"name": author.name} for author in book.authors.all()],
                "cover_image": book.cover_image.url if book.cover_image else None,
                "is_favorite": True, "saved_at": item.created_at,
            })
        return Response({
            "count": page.paginator.count, "page": page.number, "pages": page.paginator.num_pages,
            "results": results,
        })


@method_decorator(never_cache, name="dispatch")
class FavoriteView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, pk):
        book = get_object_or_404(visible_books(request.user), pk=pk)
        Favorite.objects.get_or_create(user=request.user, resource=book)
        return Response({"is_favorite": True})

    def delete(self, request, pk):
        # A removal never discloses whether the book exists or is still visible.
        Favorite.objects.filter(user=request.user, resource_id=pk).delete()
        return Response(status=204)
