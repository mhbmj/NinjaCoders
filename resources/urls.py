
from django.urls import path

from .downloads import issue_download_link
from .activity import record_view
from .reading import read_content, start_reading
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
