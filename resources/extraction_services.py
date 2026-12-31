
import logging
import threading
import uuid

from datetime import timedelta

from django.db import close_old_connections, transaction
from django.db.models import Q
from django.utils import timezone

from .models import DigitalResource, ExtractedContent
from .text_extraction import (
    ExtractionHeartbeatError,
    TextExtractionError,
    extract_resource_text,
)


logger = logging.getLogger(__name__)

# A processing job without activity for this duration is considered stalled.
STALE_AFTER = timedelta(minutes=10)

# A worker refreshes its heartbeat periodically during long extraction tasks.
HEARTBEAT_INTERVAL_SECONDS = 120

# Initial attempt + at most three automatic recoveries.
MAX_AUTOMATIC_RECOVERIES = 3


def schedule_extraction(resource_id, *, only_missing=False):
    """
    Create or reset the extraction record for the resource's current file.

    This function only queues the work. It does not extract text.
    """
    with transaction.atomic():
        try:
            resource = (
                DigitalResource.objects
                .select_for_update()
                .get(pk=resource_id)
            )
        except DigitalResource.DoesNotExist:
            return None

        if (
            not resource.file_path
            or not resource.file_path.name
            or not resource.file_hash
            or not resource.file_type
        ):
            return None

        # Recheck under the resource lock in case an upload or another
        # backfill scheduled this file after the initial scan.
        if only_missing and ExtractedContent.objects.filter(
            resource=resource, file_hash=resource.file_hash
        ).exists():
            return None

        attempt_id = uuid.uuid4()

        extracted, created = (
            ExtractedContent.objects
            .select_for_update()
            .get_or_create(
                resource=resource,
                defaults={
                    "file_hash": resource.file_hash,
                    "attempt_id": attempt_id,
                    "status": ExtractedContent.Status.PENDING,
                    "heartbeat_at": None,
                    "automatic_attempts": 0,
                },
            )
        )

        if not created:
            extracted.file_hash = resource.file_hash
            extracted.attempt_id = attempt_id
            extracted.status = ExtractedContent.Status.PENDING
            extracted.content = ""
            extracted.indexed_at = None
            extracted.error_code = ""
            extracted.heartbeat_at = None
            extracted.automatic_attempts = 0
            extracted.updated_at = timezone.now()

            extracted.save(
                update_fields=[
                    "file_hash",
                    "attempt_id",
                    "status",
                    "content",
                    "indexed_at",
                    "error_code",
                    "heartbeat_at",
                    "automatic_attempts",
                    "updated_at",
                ]
            )

        return extracted.attempt_id


def _mark_processing(resource_id, attempt_id):
    """
    Atomically claim a pending extraction attempt.

    Returns the current file hash if the attempt was claimed.
    """
    with transaction.atomic():
        try:
            resource = (
                DigitalResource.objects
                .select_for_update()
                .get(pk=resource_id)
            )
        except DigitalResource.DoesNotExist:
            return None

        try:
            extracted = (
                ExtractedContent.objects
                .select_for_update()
                .get(resource_id=resource_id)
            )
        except ExtractedContent.DoesNotExist:
            return None

        if (
            extracted.attempt_id != attempt_id
            or extracted.status != ExtractedContent.Status.PENDING
            or not resource.file_hash
            or extracted.file_hash != resource.file_hash
            or not resource.file_path
            or not resource.file_path.name
        ):
            return None

        extracted.status = ExtractedContent.Status.PROCESSING
        extracted.error_code = ""
        extracted.content = ""
        extracted.indexed_at = None
        extracted.heartbeat_at = timezone.now()

        extracted.save(
            update_fields=[
                "status",
                "error_code",
                "content",
                "indexed_at",
                "heartbeat_at",
                "updated_at",
            ]
        )

        return resource.file_hash


def claim_pending_extractions(limit=20):
    """
    Atomically claim up to `limit` pending jobs.

    Resources are locked first, followed by their extraction records.
    This lock order is shared with scheduling, heartbeat and result-saving
    operations to reduce deadlock risk.

    Returns a list of (resource_id, attempt_id, file_hash) tuples.
    """
    if limit < 1:
        return []

    claimed = []

    with transaction.atomic():
        candidate_ids = list(
            ExtractedContent.objects
            .filter(status=ExtractedContent.Status.PENDING)
            .order_by("updated_at", "id")
            .values_list("resource_id", flat=True)[:limit]
        )

        if not candidate_ids:
            return []

        resources = list(
            DigitalResource.objects
            .select_for_update(skip_locked=True)
            .filter(pk__in=candidate_ids)
            .order_by("pk")
        )

        for resource in resources:
            if (
                not resource.file_path
                or not resource.file_path.name
                or not resource.file_hash
            ):
                continue

            try:
                extracted = (
                    ExtractedContent.objects
                    .select_for_update()
                    .get(resource_id=resource.pk)
                )
            except ExtractedContent.DoesNotExist:
                continue

            # Recheck after acquiring both locks.
            if (
                extracted.status != ExtractedContent.Status.PENDING
                or extracted.file_hash != resource.file_hash
            ):
                continue

            now = timezone.now()

            extracted.status = ExtractedContent.Status.PROCESSING
            extracted.content = ""
            extracted.indexed_at = None
            extracted.error_code = ""
            extracted.heartbeat_at = now

            extracted.save(
                update_fields=[
                    "status",
                    "content",
                    "indexed_at",
                    "error_code",
                    "heartbeat_at",
                    "updated_at",
                ]
            )

            claimed.append(
                (
                    resource.pk,
                    extracted.attempt_id,
                    resource.file_hash,
                )
            )

    return claimed


def recover_stalled_extractions():
    """
    Recover processing jobs that have not reported activity for 10 minutes.

    Each stalled job receives a new attempt ID when it is returned to pending.
    After three automatic recoveries, another stalled attempt becomes failed.

    Returns:
        {"requeued": int, "failed": int}
    """
    cutoff = timezone.now() - STALE_AFTER

    stalled_query = (
        Q(
            status=ExtractedContent.Status.PROCESSING,
            heartbeat_at__lte=cutoff,
        )
        |
        Q(
            status=ExtractedContent.Status.PROCESSING,
            heartbeat_at__isnull=True,
            updated_at__lte=cutoff,
        )
    )

    candidate_ids = list(
        ExtractedContent.objects
        .filter(stalled_query)
        .order_by("updated_at", "id")
        .values_list("resource_id", flat=True)
    )

    if not candidate_ids:
        return {"requeued": 0, "failed": 0}

    requeued = 0
    failed = 0

    with transaction.atomic():
        resources = list(
            DigitalResource.objects
            .select_for_update(skip_locked=True)
            .filter(pk__in=candidate_ids)
            .order_by("pk")
        )

        for resource in resources:
            try:
                extracted = (
                    ExtractedContent.objects
                    .select_for_update()
                    .get(resource_id=resource.pk)
                )
            except ExtractedContent.DoesNotExist:
                continue

            # Recheck staleness after acquiring the locks.
            if extracted.status != ExtractedContent.Status.PROCESSING:
                continue

            if (
                extracted.heartbeat_at is not None
                and extracted.heartbeat_at > cutoff
            ):
                continue

            if (
                extracted.heartbeat_at is None
                and extracted.updated_at > cutoff
            ):
                continue

            # A replaced or missing file must not be requeued.
            if (
                not resource.file_path
                or not resource.file_path.name
                or not resource.file_hash
                or extracted.file_hash != resource.file_hash
            ):
                extracted.status = ExtractedContent.Status.FAILED
                extracted.content = ""
                extracted.indexed_at = None
                extracted.error_code = "unreadable_file"
                extracted.heartbeat_at = None

                extracted.save(
                    update_fields=[
                        "status",
                        "content",
                        "indexed_at",
                        "error_code",
                        "heartbeat_at",
                        "updated_at",
                    ]
                )
                failed += 1
                continue

            if extracted.automatic_attempts < MAX_AUTOMATIC_RECOVERIES:
                extracted.automatic_attempts += 1
                extracted.attempt_id = uuid.uuid4()
                extracted.status = ExtractedContent.Status.PENDING
                extracted.content = ""
                extracted.indexed_at = None
                extracted.error_code = ""
                extracted.heartbeat_at = None

                extracted.save(
                    update_fields=[
                        "automatic_attempts",
                        "attempt_id",
                        "status",
                        "content",
                        "indexed_at",
                        "error_code",
                        "heartbeat_at",
                        "updated_at",
                    ]
                )
                requeued += 1

            else:
                extracted.status = ExtractedContent.Status.FAILED
                extracted.content = ""
                extracted.indexed_at = None
                extracted.error_code = "extraction_failed"
                extracted.heartbeat_at = None

                extracted.save(
                    update_fields=[
                        "status",
                        "content",
                        "indexed_at",
                        "error_code",
                        "heartbeat_at",
                        "updated_at",
                    ]
                )
                failed += 1

    if requeued or failed:
        logger.warning(
            "Stalled extraction recovery completed: requeued=%s failed=%s",
            requeued,
            failed,
        )

    return {
        "requeued": requeued,
        "failed": failed,
    }


def _update_heartbeat(resource_id, attempt_id, file_hash):
    """
    Update worker activity only while the same attempt and file are current.

    Returns False when the attempt is stale or no longer processing.
    """
    with transaction.atomic():
        try:
            resource = (
                DigitalResource.objects
                .select_for_update()
                .get(pk=resource_id)
            )
        except DigitalResource.DoesNotExist:
            return False

        try:
            extracted = (
                ExtractedContent.objects
                .select_for_update()
                .get(resource_id=resource_id)
            )
        except ExtractedContent.DoesNotExist:
            return False

        if (
            resource.file_hash != file_hash
            or extracted.file_hash != file_hash
            or extracted.attempt_id != attempt_id
            or extracted.status != ExtractedContent.Status.PROCESSING
        ):
            return False

        extracted.heartbeat_at = timezone.now()

        extracted.save(
            update_fields=[
                "heartbeat_at",
                "updated_at",
            ]
        )

        return True


def _save_success(resource_id, attempt_id, file_hash, content):
    """
    Save extracted text only if the resource still uses this attempt and file.
    """
    with transaction.atomic():
        try:
            resource = (
                DigitalResource.objects
                .select_for_update()
                .get(pk=resource_id)
            )
        except DigitalResource.DoesNotExist:
            return False

        try:
            extracted = (
                ExtractedContent.objects
                .select_for_update()
                .get(resource_id=resource_id)
            )
        except ExtractedContent.DoesNotExist:
            return False

        if (
            resource.file_hash != file_hash
            or extracted.file_hash != file_hash
            or extracted.attempt_id != attempt_id
            or extracted.status != ExtractedContent.Status.PROCESSING
        ):
            return False

        if not content or not content.strip():
            _save_failure_locked(
                extracted,
                "no_text",
            )
            return False

        extracted.content = content
        extracted.status = ExtractedContent.Status.READY
        extracted.indexed_at = timezone.now()
        extracted.error_code = ""
        extracted.heartbeat_at = None

        extracted.save(
            update_fields=[
                "content",
                "status",
                "indexed_at",
                "error_code",
                "heartbeat_at",
                "updated_at",
            ]
        )

        return True


def _save_failure_locked(extracted, error_code):
    """Save a failure while the extracted-content row is already locked."""
    extracted.status = ExtractedContent.Status.FAILED
    extracted.content = ""
    extracted.indexed_at = None
    extracted.error_code = error_code
    extracted.heartbeat_at = None

    extracted.save(
        update_fields=[
            "status",
            "content",
            "indexed_at",
            "error_code",
            "heartbeat_at",
            "updated_at",
        ]
    )


def _save_failure(resource_id, attempt_id, file_hash, error_code):
    """
    Save an extraction error only if the attempt is still current.
    """
    with transaction.atomic():
        try:
            resource = (
                DigitalResource.objects
                .select_for_update()
                .get(pk=resource_id)
            )
        except DigitalResource.DoesNotExist:
            return False

        try:
            extracted = (
                ExtractedContent.objects
                .select_for_update()
                .get(resource_id=resource_id)
            )
        except ExtractedContent.DoesNotExist:
            return False

        if (
            resource.file_hash != file_hash
            or extracted.file_hash != file_hash
            or extracted.attempt_id != attempt_id
            or extracted.status != ExtractedContent.Status.PROCESSING
        ):
            return False

        _save_failure_locked(extracted, error_code)
        return True


def _run_heartbeat_thread(
    resource_id,
    attempt_id,
    file_hash,
    stop_event,
    invalidated_event,
):
    """
    Keep a long-running extraction alive with periodic database heartbeats.

    The thread owns its database connections and closes them when finished.
    """
    close_old_connections()

    try:
        while not stop_event.wait(HEARTBEAT_INTERVAL_SECONDS):
            try:
                is_current = _update_heartbeat(
                    resource_id,
                    attempt_id,
                    file_hash,
                )
            except Exception:
                logger.exception(
                    "Heartbeat update failed for resource %s",
                    resource_id,
                )
                continue

            if not is_current:
                invalidated_event.set()
                return

    finally:
        close_old_connections()


def _process_claimed_extraction(resource_id, attempt_id, file_hash):
    """
    Perform extraction for an attempt that has already been claimed.

    The extraction itself runs outside a database transaction.
    """
    stop_event = threading.Event()
    invalidated_event = threading.Event()

    def heartbeat_callback():
        if invalidated_event.is_set():
            raise ExtractionHeartbeatError(
                "Extraction attempt is no longer current."
            )

        is_current = _update_heartbeat(
            resource_id,
            attempt_id,
            file_hash,
        )

        if not is_current:
            invalidated_event.set()
            raise ExtractionHeartbeatError(
                "Extraction attempt is no longer current."
            )

    heartbeat_thread = threading.Thread(
        target=_run_heartbeat_thread,
        args=(
            resource_id,
            attempt_id,
            file_hash,
            stop_event,
            invalidated_event,
        ),
        name=f"extraction-heartbeat-{resource_id}",
        daemon=True,
    )

    heartbeat_thread.start()

    try:
        resource = DigitalResource.objects.get(pk=resource_id)

        content = extract_resource_text(
            resource,
            heartbeat_callback=heartbeat_callback,
        )

        if invalidated_event.is_set():
            return False

    except ExtractionHeartbeatError:
        logger.info(
            "Extraction attempt became stale for resource %s",
            resource_id,
        )
        return False

    except TextExtractionError as exc:
        _save_failure(
            resource_id,
            attempt_id,
            file_hash,
            exc.code,
        )
        logger.warning(
            "Text extraction failed for resource %s: %s",
            resource_id,
            exc.code,
        )
        return False

    except Exception:
        _save_failure(
            resource_id,
            attempt_id,
            file_hash,
            "extraction_failed",
        )
        logger.exception(
            "Unexpected text extraction error for resource %s",
            resource_id,
        )
        return False

    finally:
        stop_event.set()
        heartbeat_thread.join(
            timeout=HEARTBEAT_INTERVAL_SECONDS + 5
        )

    return _save_success(
        resource_id,
        attempt_id,
        file_hash,
        content,
    )


def process_claimed_extraction(resource_id, attempt_id, file_hash):
    """
    Process a job already claimed by claim_pending_extractions().
    """
    return _process_claimed_extraction(
        resource_id,
        attempt_id,
        file_hash,
    )


def process_extraction(resource_id, attempt_id):
    """
    Process one pending extraction attempt using the legacy direct interface.

    This remains available for existing callers and tests.
    """
    file_hash = _mark_processing(resource_id, attempt_id)

    if file_hash is None:
        return False

    return _process_claimed_extraction(
        resource_id,
        attempt_id,
        file_hash,
    )
