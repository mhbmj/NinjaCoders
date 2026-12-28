from django.urls import path

from .admin_views import AdminGroupListView, AdminPermissionListCreateView, AdminPermissionRevokeView

urlpatterns = [
    path("groups/", AdminGroupListView.as_view(), name="admin-group-list"),
    path(
        "permissions/",
        AdminPermissionListCreateView.as_view(),
        name="admin-permission-create",
    ),
    path(
        "permissions/",
        AdminPermissionListCreateView.as_view(),
        name="admin-permission-list",
    ),
    path(
        "permissions/<int:pk>/revoke/",
        AdminPermissionRevokeView.as_view(),
        name="admin-permission-revoke",
    ),
]
