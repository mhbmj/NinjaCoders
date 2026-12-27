
from django.urls import path

from .downloads import issue_download_link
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
    path("<int:pk>/download-link/", issue_download_link, name="resource-download-link"),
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
