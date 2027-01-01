
from datetime import timedelta

from django.core.management import call_command
from django.core.management.base import CommandError
from django.core.management import CommandError
from django.test import TestCase
from django.utils import timezone

from access.tests import make_user
from resources.models import ResourceImportBatch


class ResourceImportBatchRecoveryTests(TestCase):
    def setUp(self):
        self.user = make_user(
            "batch_recovery_librarian",
            "LIBRARIAN",
        )

    def create_batch(self, status, updated_at=None):
        batch = ResourceImportBatch.objects.create(
            created_by=self.user,
            fingerprint=(
                f"fingerprint-{status}-{ResourceImportBatch.objects.count()}"
            ),
            status=status,
        )

        if updated_at is not None:
            ResourceImportBatch.objects.filter(pk=batch.pk).update(
                updated_at=updated_at
            )
            batch.refresh_from_db()

        return batch

    def test_stale_processing_batch_becomes_failed(self):
        stale_time = timezone.now() - timedelta(hours=2)

        batch = self.create_batch(
            ResourceImportBatch.Status.PROCESSING,
            stale_time,
        )

        call_command(
            "recover_resource_import_batches",
            minutes=30,
        )

        batch.refresh_from_db()

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.FAILED,
        )

        self.assertIn("error", batch.result)

    def test_recent_processing_batch_is_not_recovered(self):
        batch = self.create_batch(
            ResourceImportBatch.Status.PROCESSING,
            timezone.now(),
        )

        call_command(
            "recover_resource_import_batches",
            minutes=30,
        )

        batch.refresh_from_db()

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.PROCESSING,
        )

    def test_completed_batch_is_not_changed(self):
        batch = self.create_batch(
            ResourceImportBatch.Status.COMPLETED,
            timezone.now() - timedelta(hours=2),
        )

        call_command(
            "recover_resource_import_batches",
            minutes=30,
        )

        batch.refresh_from_db()

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.COMPLETED,
        )

    def test_failed_batch_is_not_changed(self):
        batch = self.create_batch(
            ResourceImportBatch.Status.FAILED,
            timezone.now() - timedelta(hours=2),
        )

        call_command(
            "recover_resource_import_batches",
            minutes=30,
        )

        batch.refresh_from_db()

        self.assertEqual(
            batch.status,
            ResourceImportBatch.Status.FAILED,
        )

    def test_invalid_recovery_timeout_is_rejected(self):
        with self.assertRaises(CommandError):
            call_command(
                "recover_resource_import_batches",
                minutes=0,
            )
