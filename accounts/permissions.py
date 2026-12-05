from rest_framework.permissions import BasePermission

from .models import CustomUser

Role = CustomUser.Role


def _has_role(request, roles):
    user = request.user
    return bool(user and user.is_authenticated and user.role in roles)


class IsAdminUser(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, (Role.ADMIN,))


class IsLibrarian(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, (Role.LIBRARIAN, Role.ADMIN))


class IsResearcher(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, (Role.RESEARCHER,))