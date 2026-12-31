
"""API endpoint for search suggestions."""

from django.utils.cache import add_never_cache_headers

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from access.services import VIEW_METADATA, accessible_resources
from resources.models import DigitalResource
from resources.suggestions import get_search_suggestions


@api_view(["GET"])
@permission_classes([AllowAny])
def search_suggestions(request):
    """Return suggestions based only on resources visible to the user."""

    queryset = accessible_resources(
        request.user,
        DigitalResource.objects.all(),
        VIEW_METADATA,
    )

    query = request.query_params.get("q", "")

    result = get_search_suggestions(
        queryset=queryset,
        query=query,
    )

    response = Response(result)
    add_never_cache_headers(response)

    return response
