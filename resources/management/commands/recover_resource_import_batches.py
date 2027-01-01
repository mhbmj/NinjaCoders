
from datetime import timedelta

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from resources.models import ResourceImportBatch


class Command(BaseCommand):
    help = (
        "Mark resource import batches stuck in PROCESSING as FAILED "
        "so they can be retried."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--minutes",
            type=int,
            default=30,
            help="Minimum age in minutes before a processing batch is stale.",
        )

    def handle(self, *args, **options):
        minutes = options["minutes"]

        if minutes <= 0:
            raise CommandError("--minutes must be a positive integer.")

        now = timezone.now()
        cutoff = now - timedelta(minutes=minutes)

        error_result = {
            "error": (
                "Batch was marked as failed because processing "
                "did not finish within the recovery timeout."
            )
        }

        with transaction.atomic():
            stale_batches = list(
                ResourceImportBatch.objects.select_for_update().filter(
                    status=ResourceImportBatch.Status.PROCESSING,
                    updated_at__lt=cutoff,
                )
            )

            for batch in stale_batches:
                batch.status = ResourceImportBatch.Status.FAILED

                # Preserve saved row results for safe retry.
                if not batch.result:
                    batch.result = error_result

                batch.updated_at = now
                batch.save(
                    update_fields=[
                        "status",
                        "result",
                        "updated_at",
                    ]
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Recovered {len(stale_batches)} stale resource import batch(es)."
            )
        )
