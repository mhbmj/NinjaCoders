
from django.urls import path

from .downloads import issue_download_link
from .processing_views import (
    resource_processing_status,
    retry_resource_processing,
)
from .suggestions_views import search_suggestions
from .views import (
    ResourceListCreateView,
    ResourceDetailView,
    DraftCreateView,
    publish_resource,
    CategoryListView,
    AuthorListView,
    PublisherListView,
)


urlpatterns = [
    path(
        "suggestions/",
        search_suggestions,
        name="resource-search-suggestions",
    ),
    path(
        "<int:pk>/download-link/",
        issue_download_link,
        name="resource-download-link",
    ),
    path(
        "<int:pk>/processing/",
        resource_processing_status,
        name="resource-processing-status",
    ),
    path(
        "<int:pk>/processing/retry/",
        retry_resource_processing,
        name="resource-processing-retry",
    ),
    path(
        "",
        ResourceListCreateView.as_view(),
        name="resource-list-create",
    ),
    path(
        "drafts/",
        DraftCreateView.as_view(),
        name="resource-draft-create",
    ),
    path(
        "<int:pk>/publish/",
        publish_resource,
        name="resource-publish",
    ),
    path(
        "<int:pk>/",
        ResourceDetailView.as_view(),
        name="resource-detail",
    ),
]
