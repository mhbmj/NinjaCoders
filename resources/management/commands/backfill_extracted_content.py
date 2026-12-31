"""Queue legacy resources once without resetting current extraction attempts."""

from django.core.management.base import BaseCommand
from django.db.models import F

from resources.extraction_services import schedule_extraction
from resources.models import DigitalResource


class Command(BaseCommand):
    help = "Queue PDF and EPUB files with no extraction for the current file hash."

    def handle(self, *args, **options):
        candidates = (
            DigitalResource.objects.filter(
                file_path__gt="", file_hash__gt="", file_type__in=DigitalResource.FileType.values,
            )
            .exclude(extracted_content__file_hash=F("file_hash"))
            .order_by("pk")
            .values_list("pk", flat=True)
        )
        queued = 0
        for pk in candidates.iterator(chunk_size=200):
            if schedule_extraction(pk, only_missing=True) is not None:
                queued += 1
        self.stdout.write(f"Queued: {queued}")
