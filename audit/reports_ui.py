"""Opt-in dashboard integration test: python manage.py test audit.reports_ui."""
import os
import shutil
import subprocess
from datetime import timedelta
from uuid import uuid4

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import LiveServerTestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import AccessToken

from resources.models import DigitalResource
from .models import ResourceActivityLog


class AdminReportsUITests(LiveServerTestCase):
    host = "127.0.0.1"

    def test_dashboard_with_real_reports(self):
        node = shutil.which("node")
        frontend = settings.BASE_DIR / "frontend"
        vitest = frontend / "node_modules/vitest/vitest.mjs"
        self.assertTrue(node and vitest.exists(), "Install Node.js and run npm ci in frontend.")

        users = get_user_model().objects
        admin = users.create_user("reports_admin", "admin@example.org", role="ADMIN")
        reader = users.create_user("reports_member", "reader@example.org", role="MEMBER")
        book = DigitalResource.objects.create(created_by=admin, title="کتاب آزمون آمار", status="published")
        for status in ("draft", "archived"):
            DigitalResource.objects.create(created_by=admin, title=status, status=status)

        kinds = ResourceActivityLog.Type
        for kind, count in [(kinds.VIEW_PAGE, 5), (kinds.READ_START, 4), (kinds.DOWNLOAD, 1)]:
            ResourceActivityLog.objects.bulk_create([
                ResourceActivityLog(resource=book, user=reader, event_id=uuid4(), activity_type=kind)
                for _ in range(count)
            ])
        # All ten events belong in the 30-day report, but none belong to today.
        ResourceActivityLog.objects.filter(resource=book).update(created_at=timezone.now() - timedelta(days=2))
        old = ResourceActivityLog.objects.create(
            resource=book, user=reader, event_id=uuid4(), activity_type=kinds.DOWNLOAD,
        )
        ResourceActivityLog.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=40))

        subprocess.run(
            [node, str(vitest), "run", "--config", "vite.config.cjs", "AdminReports.live.test.jsx"],
            cwd=frontend, check=True, timeout=120,
            env=dict(os.environ, REPORTS_TEST_URL=self.live_server_url,
                     REPORTS_TEST_ADMIN=str(AccessToken.for_user(admin)),
                     REPORTS_TEST_MEMBER=str(AccessToken.for_user(reader))),
        )
