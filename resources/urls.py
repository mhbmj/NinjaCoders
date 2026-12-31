
from django.urls import path

from .downloads import issue_download_link
from .activity import record_view
from .reading import read_content, start_reading
from .processing_views import (
    resource_processing_status,
    retry_resource_processing,
)
from .suggestions_views import search_suggestions
from .views import (
    ResourceListCreateView,
    ResourceDetailView,
    DraftCreateView,
    permanent_delete_resource,
    publish_resource,
    CategoryListView,
    AuthorListView,
    PublisherListView,
)


urlpatterns = [
    path("<int:pk>/permanent/", permanent_delete_resource, name="resource-permanent-delete"),
    path("<int:pk>/download-link/", issue_download_link, name="resource-download-link"),
    path("<int:pk>/views/", record_view, name="resource-record-view"),
    path("<int:pk>/read/", start_reading, name="resource-read"),
    path("<int:pk>/read/content/", read_content, name="resource-read-content"),
    path(
        "suggestions/",
        search_suggestions,
        name="resource-search-suggestions",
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
