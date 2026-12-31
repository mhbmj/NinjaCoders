import uuid
from datetime import datetime, timezone as dt_timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from resources.models import DigitalResource
from .models import ResourceActivityLog, record_action

PERIOD = {"date_from": "2026-12-28", "date_to": "2026-12-30"}


def at(day, hour, minute=0):
    return datetime(2026, 12, day, hour, minute, tzinfo=dt_timezone.utc)


class ReportTests(APITestCase):
    def setUp(self):
        users = get_user_model().objects
        self.admin = users.create_user("boss", "boss@example.org", role="ADMIN")
        self.reader = users.create_user("reader", "reader@example.org")
        self.first = DigitalResource.objects.create(created_by=self.admin, title="one", status="published")
        self.second = DigitalResource.objects.create(created_by=self.admin, title="two", status="archived")
        for resource, user, kind, when in (
            (self.first, self.reader, "VIEW_PAGE", at(29, 10)),
            (self.first, self.reader, "VIEW_PAGE", at(29, 11)),
            (self.first, None, "VIEW_PAGE", at(29, 12)),
            (self.second, self.reader, "READ_START", at(29, 10)),
            (self.second, self.reader, "DOWNLOAD", at(30, 20, 29)),
            (self.second, self.reader, "DOWNLOAD", at(30, 20, 30)),  # روز بعد به وقت تهران
            (self.first, self.reader, "VIEW_PAGE", at(27, 20, 29)),  # روز قبل به وقت تهران
        ):
            event = ResourceActivityLog.objects.create(
                resource=resource, user=user, activity_type=kind, event_id=uuid.uuid4()
            )
            ResourceActivityLog.objects.filter(pk=event.pk).update(created_at=when)
        self.client.force_authenticate(self.admin)

    def get(self, name, **params):
        return self.client.get(reverse(name), {**PERIOD, **params})

    def test_summary_counts_real_events_in_tehran_days(self):
        response = self.get("report-summary")
        self.assertEqual(response.status_code, 200, response.data)
        period = response.data["period"]
        self.assertEqual(
            (period["page_views"], period["reading_starts"], period["successful_downloads"]), (3, 1, 1)
        )
        self.assertEqual(period["unique_authenticated_visitors"], 1)
        current = response.data["current"]
        self.assertEqual(current["users_total"], 2)
        self.assertEqual(current["by_status"], {"draft": 0, "published": 1, "archived": 1})
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_popular_resources_ordering_and_pages(self):
        response = self.get("report-popular-resources", page_size=1)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(response.data["results"], [{
            "resource_id": self.first.pk, "title": "one",
            "page_views": 3, "reading_starts": 0, "successful_downloads": 0,
        }])
        self.assertIn("page=2", response.data["next"])
        response = self.get("report-popular-resources", ordering="-successful_downloads")
        self.assertEqual(response.data["results"][0]["resource_id"], self.second.pk)
        self.assertEqual(self.get("report-popular-resources", page=5).status_code, 404)

    def test_file_replacement_history_is_filterable(self):
        with patch("django.utils.timezone.now", return_value=at(29, 9)):
            record_action(self.admin, "resource.file_replaced", self.second, previous_version=7)
        row = self.get("audit-log-list", action_type="resource.file_replaced").data["results"][0]
        self.assertEqual(row["actor_username"], self.admin.username)
        self.assertEqual(row["previous_version"], 7)
        self.assertEqual(row["target_id"], self.second.pk)
        self.assertNotIn("file_path", row)

    def test_audit_log_filters(self):
        with patch("django.utils.timezone.now", return_value=at(29, 9)):
            record_action(self.admin, "resource.archived", self.second)
            record_action(self.reader, "permission.grant", self.first)
        response = self.get("audit-log-list", actor_id=self.admin.pk, action_type="resource.archived")
        self.assertEqual(response.data["count"], 1, response.data)
        self.assertEqual(response.data["results"][0]["target_id"], self.second.pk)
        self.assertEqual(self.get("audit-log-list").data["count"], 2)
        self.assertEqual(self.get("audit-log-list", action_type="none").data["results"], [])

    def test_invalid_parameters(self):
        for name, params, field in (
            ("report-summary", {"date_to": "2026-12-01"}, "date_to"),
            ("report-summary", {"date_from": "28/12/2026"}, "date_from"),
            ("report-summary", {"page": "1"}, "page"),
            ("report-popular-resources", {"ordering": "title"}, "ordering"),
            ("report-popular-resources", {"page_size": "0"}, "page_size"),
            ("audit-log-list", {"actor_id": "x"}, "actor_id"),
        ):
            response = self.get(name, **params)
            self.assertEqual(response.status_code, 400, (name, params))
            self.assertIn(field, response.data["errors"])

    def test_only_active_admin_has_access(self):
        names = ("report-summary", "report-popular-resources", "audit-log-list")
        librarian = get_user_model().objects.create_user("lib", "lib@example.org", role="LIBRARIAN")
        for user, status in ((self.reader, 403), (librarian, 403), (None, 401)):
            self.client.force_authenticate(user)
            for name in names:
                response = self.get(name)
                self.assertEqual(response.status_code, status)
                self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_reports_are_read_only(self):
        for name in ("report-summary", "report-popular-resources", "audit-log-list"):
            self.assertEqual(self.client.post(reverse(name)).status_code, 405)
            self.assertEqual(self.client.delete(reverse(name)).status_code, 405)
