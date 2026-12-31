
import hashlib
from io import StringIO
import tempfile
import uuid
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone

from .extraction_services import (
    MAX_AUTOMATIC_RECOVERIES,
    process_extraction,
    recover_stalled_extractions,
    schedule_extraction,
)
from .models import (
    Author,
    Category,
    DigitalResource,
    ExtractedContent,
    Publisher,
)
from .text_extraction import TextExtractionError


User = get_user_model()


class ExtractionServiceTests(TestCase):

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)

        media_override = override_settings(
            MEDIA_ROOT=self.temp_dir.name
        )
        media_override.enable()
        self.addCleanup(media_override.disable)

        self.user = User.objects.create_user(
            username="extraction_test_user",
            email="extraction@example.com",
            password="test-password-123",
        )

        self.category = Category.objects.create(
            name="Extraction Test Category",
            slug="extraction-test-category",
        )

        self.publisher = Publisher.objects.create(
            name="Extraction Test Publisher"
        )

        self.author = Author.objects.create(
            name="Extraction Test Author"
        )

        self.file_content = b"%PDF-1.4\nExtraction service test file\n"
        self.file_hash = hashlib.sha256(
            self.file_content
        ).hexdigest()

        self.resource = DigitalResource.objects.create(
            title="Extraction Test Book",
            publisher=self.publisher,
            category=self.category,
            publication_year=2024,
            language="en",
            file_type=DigitalResource.FileType.PDF,
            file_size=len(self.file_content),
            file_hash=self.file_hash,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
            created_by=self.user,
        )

        self.resource.authors.add(self.author)

        self.resource.file_path.save(
            "extraction_test.pdf",
            ContentFile(self.file_content),
            save=False,
        )

        self.resource.save(
            update_fields=["file_path"]
        )

    def replace_resource_file_metadata(self):
        """
        Simulate successful registration of a replacement file.

        The test changes the current file hash and schedules a new
        extraction attempt. Actual file validation and storage are
        covered by resource serializer tests.
        """
        replacement_content = b"%PDF-1.4\nReplacement file content\n"
        replacement_hash = hashlib.sha256(
            replacement_content
        ).hexdigest()

        self.assertNotEqual(
            self.resource.file_hash,
            replacement_hash,
        )

        self.resource.file_hash = replacement_hash
        self.resource.file_size = len(replacement_content)
        self.resource.save(
            update_fields=["file_hash", "file_size"]
        )

        new_attempt_id = schedule_extraction(
            self.resource.pk
        )

        return new_attempt_id, replacement_hash

    def create_stalled_extraction(self, automatic_attempts=0):
        """
        Create an extraction attempt with an expired heartbeat.
        """
        extracted = ExtractedContent.objects.create(
            resource=self.resource,
            file_hash=self.resource.file_hash,
            attempt_id=uuid.uuid4(),
            status=ExtractedContent.Status.PROCESSING,
            content="",
            heartbeat_at=(
                timezone.now() - timedelta(minutes=30)
            ),
            automatic_attempts=automatic_attempts,
        )

        return extracted

    def test_backfill_only_schedules_missing_or_replaced_files(self):
        empty = DigitalResource.objects.create(title="Empty draft", created_by=self.user)
        call_command("backfill_extracted_content", stdout=StringIO())
        self.assertFalse(ExtractedContent.objects.filter(resource=empty).exists())
        row = ExtractedContent.objects.get(resource=self.resource)
        original = row.attempt_id
        self.assertEqual(row.status, "pending")
        call_command("backfill_extracted_content", stdout=StringIO())
        row.refresh_from_db()
        self.assertEqual(row.attempt_id, original)
        self.resource.file_hash = "b" * 64
        self.resource.save(update_fields=["file_hash"])
        call_command("backfill_extracted_content", stdout=StringIO())
        row.refresh_from_db()
        self.assertNotEqual(row.attempt_id, original)
        self.assertEqual(row.file_hash, self.resource.file_hash)

    def test_schedule_extraction_creates_pending_record(self):
        attempt_id = schedule_extraction(
            self.resource.pk
        )

        self.assertIsNotNone(attempt_id)

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertEqual(
            extracted.file_hash,
            self.resource.file_hash,
        )
        self.assertEqual(
            extracted.attempt_id,
            attempt_id,
        )
        self.assertEqual(extracted.content, "")
        self.assertEqual(extracted.error_code, "")
        self.assertIsNone(extracted.indexed_at)
        self.assertIsNone(extracted.heartbeat_at)
        self.assertEqual(extracted.automatic_attempts, 0)

    def test_schedule_extraction_resets_previous_attempt(self):
        old_attempt_id = schedule_extraction(
            self.resource.pk
        )

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        extracted.status = ExtractedContent.Status.FAILED
        extracted.error_code = "extraction_failed"
        extracted.content = ""
        extracted.heartbeat_at = None
        extracted.automatic_attempts = 2
        extracted.save()

        new_attempt_id = schedule_extraction(
            self.resource.pk
        )

        extracted.refresh_from_db()

        self.assertNotEqual(
            old_attempt_id,
            new_attempt_id,
        )
        self.assertEqual(
            extracted.attempt_id,
            new_attempt_id,
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertEqual(extracted.error_code, "")
        self.assertEqual(extracted.content, "")
        self.assertIsNone(extracted.indexed_at)
        self.assertIsNone(extracted.heartbeat_at)
        self.assertEqual(extracted.automatic_attempts, 0)

    @patch(
        "resources.extraction_services.extract_resource_text"
    )
    def test_successful_extraction_saves_text_as_ready(
        self,
        mock_extract,
    ):
        expected_text = "متن آزمایشی کتاب برای جستجو"

        mock_extract.return_value = expected_text

        attempt_id = schedule_extraction(
            self.resource.pk
        )

        result = process_extraction(
            self.resource.pk,
            attempt_id,
        )

        self.assertTrue(result)

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.READY,
        )
        self.assertEqual(
            extracted.content,
            expected_text,
        )
        self.assertEqual(extracted.error_code, "")
        self.assertIsNotNone(extracted.indexed_at)
        self.assertIsNone(extracted.heartbeat_at)

        mock_extract.assert_called_once()

    @patch(
        "resources.extraction_services.extract_resource_text"
    )
    def test_extraction_error_saves_failed_status(
        self,
        mock_extract,
    ):
        mock_extract.side_effect = TextExtractionError(
            "unreadable_file",
            "The PDF file cannot be read.",
        )

        attempt_id = schedule_extraction(
            self.resource.pk
        )

        result = process_extraction(
            self.resource.pk,
            attempt_id,
        )

        self.assertFalse(result)

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.FAILED,
        )
        self.assertEqual(
            extracted.error_code,
            "unreadable_file",
        )
        self.assertEqual(extracted.content, "")
        self.assertIsNone(extracted.indexed_at)
        self.assertIsNone(extracted.heartbeat_at)

    @patch(
        "resources.extraction_services.extract_resource_text"
    )
    def test_old_attempt_cannot_overwrite_replacement_file(
        self,
        mock_extract,
    ):
        old_attempt_id = schedule_extraction(
            self.resource.pk
        )

        old_file_hash = self.resource.file_hash
        old_text = "متن استخراج‌شده از فایل قدیمی"

        replacement_state = {}

        def simulate_file_replacement(
            resource,
            heartbeat_callback=None,
        ):
            new_attempt_id, new_file_hash = (
                self.replace_resource_file_metadata()
            )

            replacement_state["attempt_id"] = new_attempt_id
            replacement_state["file_hash"] = new_file_hash

            self.assertNotEqual(
                old_attempt_id,
                new_attempt_id,
            )
            self.assertNotEqual(
                old_file_hash,
                new_file_hash,
            )

            return old_text

        mock_extract.side_effect = simulate_file_replacement

        result = process_extraction(
            self.resource.pk,
            old_attempt_id,
        )

        self.assertFalse(result)

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        self.assertEqual(
            extracted.attempt_id,
            replacement_state["attempt_id"],
        )
        self.assertEqual(
            extracted.file_hash,
            replacement_state["file_hash"],
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertEqual(extracted.content, "")
        self.assertEqual(extracted.error_code, "")
        self.assertIsNone(extracted.indexed_at)
        self.assertIsNone(extracted.heartbeat_at)

    @patch(
        "resources.extraction_services.extract_resource_text"
    )
    def test_old_attempt_failure_cannot_change_replacement_status(
        self,
        mock_extract,
    ):
        old_attempt_id = schedule_extraction(
            self.resource.pk
        )

        replacement_state = {}

        def simulate_replacement_then_failure(
            resource,
            heartbeat_callback=None,
        ):
            new_attempt_id, new_file_hash = (
                self.replace_resource_file_metadata()
            )

            replacement_state["attempt_id"] = new_attempt_id
            replacement_state["file_hash"] = new_file_hash

            raise TextExtractionError(
                "unreadable_file",
                "The old file cannot be read.",
            )

        mock_extract.side_effect = simulate_replacement_then_failure

        result = process_extraction(
            self.resource.pk,
            old_attempt_id,
        )

        self.assertFalse(result)

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        self.assertEqual(
            extracted.attempt_id,
            replacement_state["attempt_id"],
        )
        self.assertEqual(
            extracted.file_hash,
            replacement_state["file_hash"],
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertEqual(extracted.error_code, "")
        self.assertEqual(extracted.content, "")
        self.assertIsNone(extracted.indexed_at)
        self.assertIsNone(extracted.heartbeat_at)

    def test_file_hash_mismatch_cannot_start_extraction(self):
        attempt_id = schedule_extraction(
            self.resource.pk
        )

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        extracted.file_hash = "0" * 64
        extracted.save(
            update_fields=["file_hash"]
        )

        with patch(
            "resources.extraction_services.extract_resource_text"
        ) as mock_extract:
            result = process_extraction(
                self.resource.pk,
                attempt_id,
            )

        self.assertFalse(result)
        mock_extract.assert_not_called()

        extracted.refresh_from_db()

        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertEqual(extracted.content, "")
        self.assertIsNone(extracted.heartbeat_at)

    @patch(
        "resources.extraction_services.extract_resource_text"
    )
    def test_same_attempt_cannot_be_processed_twice(
        self,
        mock_extract,
    ):
        mock_extract.return_value = "متن آزمایشی"

        attempt_id = schedule_extraction(
            self.resource.pk
        )

        first_result = process_extraction(
            self.resource.pk,
            attempt_id,
        )

        second_result = process_extraction(
            self.resource.pk,
            attempt_id,
        )

        self.assertTrue(first_result)
        self.assertFalse(second_result)

        self.assertEqual(
            mock_extract.call_count,
            1,
        )

        extracted = ExtractedContent.objects.get(
            resource=self.resource
        )

        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.READY,
        )
        self.assertEqual(
            extracted.content,
            "متن آزمایشی",
        )
        self.assertIsNone(extracted.heartbeat_at)

    def test_nonexistent_resource_is_not_scheduled(self):
        attempt_id = schedule_extraction(999999)

        self.assertIsNone(attempt_id)

        self.assertFalse(
            ExtractedContent.objects.exists()
        )

    def test_stalled_job_is_requeued_with_new_attempt(self):
        extracted = self.create_stalled_extraction()

        old_attempt_id = extracted.attempt_id

        result = recover_stalled_extractions()

        extracted.refresh_from_db()

        self.assertEqual(
            result,
            {"requeued": 1, "failed": 0},
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertNotEqual(
            extracted.attempt_id,
            old_attempt_id,
        )
        self.assertEqual(
            extracted.automatic_attempts,
            1,
        )
        self.assertIsNone(extracted.heartbeat_at)
        self.assertEqual(extracted.content, "")
        self.assertEqual(extracted.error_code, "")

    def test_stalled_job_fails_after_maximum_recoveries(self):
        extracted = self.create_stalled_extraction(
            automatic_attempts=MAX_AUTOMATIC_RECOVERIES
        )

        result = recover_stalled_extractions()

        extracted.refresh_from_db()

        self.assertEqual(
            result,
            {"requeued": 0, "failed": 1},
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.FAILED,
        )
        self.assertEqual(
            extracted.error_code,
            "extraction_failed",
        )
        self.assertEqual(
            extracted.automatic_attempts,
            MAX_AUTOMATIC_RECOVERIES,
        )
        self.assertIsNone(extracted.heartbeat_at)
        self.assertEqual(extracted.content, "")
        self.assertIsNone(extracted.indexed_at)

    def test_missing_file_path_fails_without_requeue(self):
        extracted = self.create_stalled_extraction()

        self.resource.file_path = ""
        self.resource.save(
            update_fields=["file_path"]
        )

        result = recover_stalled_extractions()

        extracted.refresh_from_db()

        self.assertEqual(
            result,
            {"requeued": 0, "failed": 1},
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.FAILED,
        )
        self.assertEqual(
            extracted.error_code,
            "unreadable_file",
        )
        self.assertEqual(
            extracted.automatic_attempts,
            0,
        )
        self.assertIsNone(extracted.heartbeat_at)

    def test_recent_heartbeat_is_not_recovered(self):
        extracted = self.create_stalled_extraction()

        extracted.heartbeat_at = timezone.now()
        extracted.save(
            update_fields=["heartbeat_at"]
        )

        result = recover_stalled_extractions()

        extracted.refresh_from_db()

        self.assertEqual(
            result,
            {"requeued": 0, "failed": 0},
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PROCESSING,
        )
        self.assertIsNotNone(extracted.heartbeat_at)

    def test_scheduling_resets_automatic_recovery_counter(self):
        extracted = self.create_stalled_extraction(
            automatic_attempts=MAX_AUTOMATIC_RECOVERIES
        )

        new_attempt_id = schedule_extraction(
            self.resource.pk
        )

        extracted.refresh_from_db()

        self.assertEqual(
            extracted.attempt_id,
            new_attempt_id,
        )
        self.assertEqual(
            extracted.status,
            ExtractedContent.Status.PENDING,
        )
        self.assertEqual(
            extracted.automatic_attempts,
            0,
        )
        self.assertIsNone(extracted.heartbeat_at)
        self.assertEqual(extracted.content, "")
        self.assertEqual(extracted.error_code, "")
