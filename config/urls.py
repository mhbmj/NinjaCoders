
from django.contrib import admin
from django.urls import include, path, re_path

from resources.downloads import download_file
from resources.organization import router as organization_router
from resources.views import (
    CategoryListView,
    AuthorListView,
    PublisherListView,
    serve_resource_cover,
)


urlpatterns = [
    path("admin/", admin.site.urls),

    path("api/files/download/", download_file, name="private-file-download"),
    path("api/auth/", include("accounts.urls")),

    path("api/resources/", include("resources.urls")),

    path("api/categories/", CategoryListView.as_view(), name="category-list"),
    path("api/authors/", AuthorListView.as_view(), name="author-list"),
    path("api/publishers/", PublisherListView.as_view(), name="publisher-list"),

    re_path(
        r"^media/resource_covers/(?P<path>.*)$",
        serve_resource_cover,
        name="resource-cover",
    ),
    path("api/", include(organization_router.urls)),
    path("api/", include("subscriptions.urls")),
    path("api/admin/", include("subscriptions.admin_urls")),

    path("api/admin/", include("accounts.admin_urls")),
    path("api/admin/", include("access.admin_urls")),
    path("api/admin/", include("audit.admin_urls")),
]
