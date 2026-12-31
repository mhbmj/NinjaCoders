from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest import skipUnless

from django.db import connection, connections
from django.urls import reverse
from rest_framework.test import APIClient, APITestCase, APITransactionTestCase

from access.tests import make_user
from audit.models import AuditLog
from .models import DigitalResource


class ResourceVersionTests(APITestCase):
    def setUp(self):
        manager = make_user("resource_editor", "LIBRARIAN")
        self.client.force_authenticate(manager)
        self.book = DigitalResource.objects.create(created_by=manager, title="Original", version=3)
        self.url = reverse("resource-detail", args=[self.book.pk])
        self.actions = [
            (self.client.patch, self.url),
            (self.client.put, self.url),
            (self.client.post, reverse("resource-publish", args=[self.book.pk])),
            (self.client.delete, self.url),
        ]

    def assert_unchanged(self):
        self.book.refresh_from_db()
        self.assertEqual((self.book.title, self.book.status, self.book.version), ("Original", "draft", 3))
        self.assertFalse(AuditLog.objects.exists())

    def test_missing_and_invalid_versions_are_rejected_before_mutation(self):
        payloads = [{}, *({"version": value} for value in (
            None, 0, -1, True, 3.2, "3", "bad", [3], {}, 2147483648,
        ))]
        for send, url in self.actions:
            for data in payloads:
                with self.subTest(method=send.__name__, data=data):
                    response = send(url, data, format="json")
                    self.assertEqual(response.status_code, 400, response.data)
                    self.assertEqual(response.data["code"], "invalid_version")
                    self.assertIn("version", response.data["errors"])
        self.assert_unchanged()

    def test_stale_requests_return_numeric_current_version_without_writing(self):
        for send, url in self.actions:
            with self.subTest(method=send.__name__):
                response = send(url, {"version": 2, "title": "Stale edit"}, format="json")
                self.assertEqual(response.status_code, 409, response.data)
                self.assertEqual(response.data["code"], "version_conflict")
                self.assertEqual(response.data["current_version"], 3)
        self.assert_unchanged()

    def test_multipart_requires_a_single_decimal_integer(self):
        for version in ("", "3.0", "3e0", ["2", "3"]):
            with self.subTest(version=version):
                response = self.client.patch(self.url, {"version": version}, format="multipart")
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(response.data["code"], "invalid_version")
        self.assert_unchanged()
        response = self.client.put(self.url, {"title": "Edited", "version": "3"}, format="multipart")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["version"], 4)

    def test_archive_invalidates_previous_version_for_all_actions(self):
        archived = self.client.delete(self.url, {"version": 3}, format="json")
        self.assertEqual(archived.status_code, 200)
        self.assertEqual(archived.data["version"], 4)
        for send, url in self.actions:
            response = send(url, {"version": 3}, format="json")
            self.assertEqual(response.status_code, 409, response.data)
            self.assertEqual(response.data["current_version"], 4)
        self.assertEqual(AuditLog.objects.count(), 1)


@skipUnless(connection.vendor == "postgresql", "Requires row locking")
class ConcurrentResourceTests(APITransactionTestCase):
    def test_only_one_of_two_simultaneous_edits_can_commit(self):
        editor = make_user("first_editor", "LIBRARIAN")
        other = make_user("second_editor", "LIBRARIAN")
        resource = DigitalResource.objects.create(title="Original", created_by=editor)
        url = reverse("resource-detail", args=[resource.pk])
        barrier = Barrier(2)

        def edit(user):
            try:
                client = APIClient()
                client.force_authenticate(user)
                barrier.wait(timeout=10)
                return client.patch(url, {"version": resource.version, "title": user.username}, format="json")
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(edit, [editor, other]))
        success, conflict = sorted(responses, key=lambda response: response.status_code)
        self.assertEqual((success.status_code, conflict.status_code), (200, 409))
        resource.refresh_from_db()
        self.assertEqual(resource.title, success.data["title"])
        self.assertEqual(resource.version, 2)
        self.assertEqual(conflict.data["current_version"], resource.version)
