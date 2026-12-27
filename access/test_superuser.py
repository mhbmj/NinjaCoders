from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase

from .services import DOWNLOAD, VIEW_METADATA, can_access

User = get_user_model()
PASSWORD = "Zq7!rT4mWx"


class SuperuserAccessTests(TestCase):
    def test_superuser_without_manager_role_is_treated_as_manager(self):
        root = User.objects.create_superuser("root", "root@example.com", PASSWORD)
        resource = SimpleNamespace(pk=1, status="draft", access_policy="confidential")
        self.assertTrue(can_access(root, resource, VIEW_METADATA))
        # مطالعه و دانلود منبع محرمانه برای او هم مجوز اختصاصی می‌خواهد
        self.assertFalse(can_access(root, resource, DOWNLOAD))

    def test_blocked_superuser_is_denied(self):
        root = User.objects.create_superuser("root2", "root2@example.com", PASSWORD)
        root.account_status = "blocked"
        root.save()
        resource = SimpleNamespace(pk=1, status="published", access_policy="public")
        self.assertFalse(can_access(root, resource, VIEW_METADATA))