from django.urls import path

from .admin_views import AdminPermissionListCreateView, AdminPermissionRevokeView

urlpatterns = [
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