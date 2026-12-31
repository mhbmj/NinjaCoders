
import time

from django.core.management.base import BaseCommand, CommandError

from resources.extraction_services import (
    claim_pending_extractions,
    process_claimed_extraction,
    recover_stalled_extractions,
)


class Command(BaseCommand):
    help = "Process pending resource text extraction jobs."

    def add_arguments(self, parser):
        parser.add_argument(
            "--once",
            action="store_true",
            help="Process the current pending queue once and exit.",
        )
        parser.add_argument(
            "--limit",
            type=int,
            default=20,
            help="Maximum number of jobs to process in one batch.",
        )
        parser.add_argument(
            "--interval",
            type=float,
            default=5.0,
            help="Seconds to wait between polling attempts.",
        )

    def handle(self, *args, **options):
        limit = options["limit"]
        interval = options["interval"]
        once = options["once"]

        if limit < 1:
            raise CommandError("--limit must be greater than zero.")

        if interval < 0:
            raise CommandError("--interval cannot be negative.")

        self.stdout.write(
            self.style.SUCCESS("Text extraction worker started.")
        )

        try:
            while True:
                recovery = recover_stalled_extractions()

                if recovery["requeued"] or recovery["failed"]:
                    self.stdout.write(
                        self.style.WARNING(
                            "Stalled extraction recovery: "
                            f"requeued={recovery['requeued']}, "
                            f"failed={recovery['failed']}"
                        )
                    )

                processed = self.process_batch(limit)

                if once:
                    self.stdout.write(
                        self.style.SUCCESS(
                            f"Queue check completed. Processed: {processed}"
                        )
                    )
                    break

                if processed == 0:
                    time.sleep(interval)

        except KeyboardInterrupt:
            self.stdout.write(
                self.style.WARNING("Text extraction worker stopped.")
            )

    def process_batch(self, limit):
        claimed_jobs = claim_pending_extractions(limit=limit)

        processed = 0

        for resource_id, attempt_id, file_hash in claimed_jobs:
            try:
                succeeded = process_claimed_extraction(
                    resource_id=resource_id,
                    attempt_id=attempt_id,
                    file_hash=file_hash,
                )

                if succeeded:
                    self.stdout.write(
                        self.style.SUCCESS(
                            f"Resource {resource_id}: extraction completed."
                        )
                    )
                else:
                    self.stdout.write(
                        self.style.WARNING(
                            f"Resource {resource_id}: extraction was not completed."
                        )
                    )

                processed += 1

            except Exception as exc:
                self.stderr.write(
                    self.style.ERROR(
                        f"Resource {resource_id}: "
                        f"unexpected worker error: {exc}"
                    )
                )

        return processed
