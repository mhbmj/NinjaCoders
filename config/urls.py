
from django.contrib import admin
from django.urls import path, include

from resources.views import (
    CategoryListView,
    AuthorListView,
    PublisherListView,
)


urlpatterns = [
    path("admin/", admin.site.urls),

    path("api/auth/", include("accounts.urls")),

    path("api/resources/", include("resources.urls")),

    path("api/categories/", CategoryListView.as_view(), name="category-list"),
    path("api/authors/", AuthorListView.as_view(), name="author-list"),
    path("api/publishers/", PublisherListView.as_view(), name="publisher-list"),
]
