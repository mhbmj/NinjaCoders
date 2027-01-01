
import hashlib
import tempfile

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest import skipUnless

from django.core.files.base import ContentFile
from django.db import close_old_connections, connection, connections
from django.test import override_settings
from django.urls import reverse

from rest_framework.test import APIClient, APITestCase, APITransactionTestCase

from access.tests import make_user
from audit.models import AuditLog
from .models import DigitalResource, Category, Publisher


def run_concurrent_request(barrier, user, method, url, data):
    """
    Run an API request using an independent database connection.
    """
    close_old_connections()

    try:
        db = connections["default"]
        db.ensure_connection()
        connection_id = id(db.connection)

        client = APIClient()
        client.force_authenticate(user)

        barrier.wait(timeout=15)

        response = getattr(client, method)(
            url,
            data,
            format="json",
        )

        return response, connection_id

    finally:
        connections.close_all()


class ResourceVersionTests(APITestCase):
    def setUp(self):
        manager = make_user("resource_editor", "LIBRARIAN")
        self.client.force_authenticate(manager)

        self.book = DigitalResource.objects.create(
            created_by=manager,
            title="Original",
            version=3,
        )

        self.url = reverse("resource-detail", args=[self.book.pk])

        self.actions = [
            (self.client.patch, self.url),
            (self.client.put, self.url),
            (
                self.client.post,
                reverse("resource-publish", args=[self.book.pk]),
            ),
            (self.client.delete, self.url),
        ]

    def assert_unchanged(self):
        self.book.refresh_from_db()

        self.assertEqual(
            (
                self.book.title,
                self.book.status,
                self.book.version,
            ),
            ("Original", "draft", 3),
        )

        self.assertFalse(AuditLog.objects.exists())

    def test_missing_and_invalid_versions_are_rejected_before_mutation(self):
        payloads = [
            {},
            *(
                {"version": value}
                for value in (
                    None,
                    0,
                    -1,
                    True,
                    3.2,
                    "3",
                    "bad",
                    [3],
                    {},
                    2147483648,
                )
            ),
        ]

        for send, url in self.actions:
            for data in payloads:
                with self.subTest(
                    method=send.__name__,
                    data=data,
                ):
                    response = send(url, data, format="json")

                    self.assertEqual(
                        response.status_code,
                        400,
                        response.data,
                    )

                    self.assertEqual(
                        response.data["code"],
                        "invalid_version",
                    )

                    self.assertIn(
                        "version",
                        response.data["errors"],
                    )

        self.assert_unchanged()

    def test_stale_requests_return_numeric_current_version_without_writing(self):
        for send, url in self.actions:
            with self.subTest(method=send.__name__):
                response = send(
                    url,
                    {
                        "version": 2,
                        "title": "Stale edit",
                    },
                    format="json",
                )

                self.assertEqual(
                    response.status_code,
                    409,
                    response.data,
                )

                self.assertEqual(
                    response.data["code"],
                    "version_conflict",
                )

                self.assertEqual(
                    response.data["current_version"],
                    3,
                )

        self.assert_unchanged()

    def test_multipart_requires_a_single_decimal_integer(self):
        for version in ("", "3.0", "3e0", ["2", "3"]):
            with self.subTest(version=version):
                response = self.client.patch(
                    self.url,
                    {"version": version},
                    format="multipart",
                )

                self.assertEqual(
                    response.status_code,
                    400,
                    response.data,
                )

                self.assertEqual(
                    response.data["code"],
                    "invalid_version",
                )

        self.assert_unchanged()

        response = self.client.put(
            self.url,
            {
                "title": "Edited",
                "version": "3",
            },
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.data,
        )

        self.assertEqual(response.data["version"], 4)

    def test_archive_invalidates_previous_version_for_all_actions(self):
        archived = self.client.delete(
            self.url,
            {"version": 3},
            format="json",
        )

        self.assertEqual(archived.status_code, 200)
        self.assertEqual(archived.data["version"], 4)

        for send, url in self.actions:
            response = send(
                url,
                {"version": 3},
                format="json",
            )

            self.assertEqual(
                response.status_code,
                409,
                response.data,
            )

            self.assertEqual(
                response.data["current_version"],
                4,
            )

        self.assertEqual(AuditLog.objects.count(), 1)


@skipUnless(
    connection.vendor == "postgresql",
    "Requires PostgreSQL row locking",
)
class ConcurrentResourceTests(APITransactionTestCase):

    def test_only_one_of_two_simultaneous_edits_can_commit(self):
        editor = make_user("first_editor", "LIBRARIAN")
        other = make_user("second_editor", "LIBRARIAN")

        resource = DigitalResource.objects.create(
            title="Original",
            created_by=editor,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
        )

        url = reverse("resource-detail", args=[resource.pk])
        initial_version = resource.version

        barrier = Barrier(2)

        updated_policy = DigitalResource.AccessPolicy.MEMBERS

        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [
                pool.submit(
                    run_concurrent_request,
                    barrier,
                    user,
                    "patch",
                    url,
                    {
                        "version": initial_version,
                        "title": user.username,
                        "access_policy": updated_policy,
                    },
                )
                for user in (editor, other)
            ]

            results = [future.result(timeout=30) for future in futures]

        responses = [result[0] for result in results]
        connection_ids = [result[1] for result in results]

        self.assertNotEqual(
            connection_ids[0],
            connection_ids[1],
            "Concurrent requests must use independent database connections.",
        )

        success_responses = [
            response
            for response in responses
            if response.status_code == 200
        ]

        conflict_responses = [
            response
            for response in responses
            if response.status_code == 409
        ]

        self.assertEqual(len(success_responses), 1)
        self.assertEqual(len(conflict_responses), 1)

        resource.refresh_from_db()

        successful_response = success_responses[0]

        self.assertEqual(
            resource.title,
            successful_response.data["title"],
        )

        self.assertEqual(
            resource.access_policy,
            updated_policy,
        )

        self.assertEqual(
            resource.version,
            initial_version + 1,
        )

        conflict = conflict_responses[0]

        self.assertEqual(
            conflict.data["current_version"],
            resource.version,
        )

        self.assertEqual(AuditLog.objects.count(), 1)

        event = AuditLog.objects.get()

        self.assertEqual(
            event.action_type,
            "resource.access_policy_changed",
        )

        self.assertEqual(event.target_id, resource.pk)

    def test_only_one_of_simultaneous_update_and_publish_can_commit(self):
        editor = make_user("update_editor", "LIBRARIAN")
        publisher_user = make_user("publish_editor", "LIBRARIAN")

        pdf_content = (
            b"%PDF-1.4\n"
            + (b"PDF concurrency test content\n" * 30)
        )

        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):

                category = Category.objects.create(
                    name="Concurrency Category",
                    slug="concurrency-category",
                )

                publisher = Publisher.objects.create(
                    name="Concurrency Publisher",
                )

                resource = DigitalResource.objects.create(
                    title="Ready for Publication",
                    created_by=editor,
                    category=category,
                    publisher=publisher,
                    publication_year=2025,
                    calendar_type="gregorian",
                    language="en",
                    file_type=DigitalResource.FileType.PDF,
                    file_size=len(pdf_content),
                    file_hash=hashlib.sha256(pdf_content).hexdigest(),
                    status=DigitalResource.Status.DRAFT,
                    access_policy=DigitalResource.AccessPolicy.PUBLIC,
                )

                resource.file_path.save(
                    "concurrent_publish_test.pdf",
                    ContentFile(pdf_content),
                    save=False,
                )

                resource.save()

                initial_version = resource.version

                update_url = reverse(
                    "resource-detail",
                    args=[resource.pk],
                )

                publish_url = reverse(
                    "resource-publish",
                    args=[resource.pk],
                )

                barrier = Barrier(2)

                with ThreadPoolExecutor(max_workers=2) as pool:
                    update_future = pool.submit(
                        run_concurrent_request,
                        barrier,
                        editor,
                        "patch",
                        update_url,
                        {
                            "version": initial_version,
                            "title": "Updated Before Publication",
                            "access_policy": DigitalResource.AccessPolicy.MEMBERS,
                        },
                    )

                    publish_future = pool.submit(
                        run_concurrent_request,
                        barrier,
                        publisher_user,
                        "post",
                        publish_url,
                        {
                            "version": initial_version,
                        },
                    )

                    update_response, update_connection = update_future.result(
                        timeout=30,
                    )

                    publish_response, publish_connection = publish_future.result(
                        timeout=30,
                    )

                self.assertNotEqual(
                    update_connection,
                    publish_connection,
                    "Update and publish must use independent database connections.",
                )

                self.assertEqual(
                    sorted([
                        update_response.status_code,
                        publish_response.status_code,
                    ]),
                    [200, 409],
                    {
                        "update": update_response.data,
                        "publish": publish_response.data,
                    },
                )

                resource.refresh_from_db()

                self.assertEqual(
                    resource.version,
                    initial_version + 1,
                )

                if update_response.status_code == 200:
                    self.assertEqual(
                        resource.status,
                        DigitalResource.Status.DRAFT,
                    )

                    self.assertEqual(
                        resource.title,
                        "Updated Before Publication",
                    )

                    self.assertEqual(
                        resource.access_policy,
                        DigitalResource.AccessPolicy.MEMBERS,
                    )

                    expected_action = "resource.access_policy_changed"
                    expected_actor = editor

                    conflict_response = publish_response

                else:
                    self.assertEqual(
                        resource.status,
                        DigitalResource.Status.PUBLISHED,
                    )

                    self.assertEqual(
                        resource.title,
                        "Ready for Publication",
                    )

                    self.assertEqual(
                        resource.access_policy,
                        DigitalResource.AccessPolicy.PUBLIC,
                    )

                    expected_action = "resource.published"
                    expected_actor = publisher_user

                    conflict_response = update_response

                self.assertEqual(
                    conflict_response.data["code"],
                    "version_conflict",
                )

                self.assertEqual(
                    conflict_response.data["current_version"],
                    resource.version,
                )

                self.assertEqual(
                    AuditLog.objects.count(),
                    1,
                )

                event = AuditLog.objects.get()

                self.assertEqual(
                    event.action_type,
                    expected_action,
                )

                self.assertEqual(
                    event.actor,
                    expected_actor,
                )

                self.assertEqual(
                    event.target_id,
                    resource.pk,
                )
