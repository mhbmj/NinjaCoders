
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from resources.management.commands.process_extracted_content import Command
from resources.models import DigitalResource, ExtractedContent


class ProcessExtractedContentCommandTests(TestCase):

    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(
            username="extraction_test_user",
            email="extraction_test@example.com",
            password="TestPassword123!",
        )

    @patch(
        "resources.management.commands.process_extracted_content."
        "process_claimed_extraction"
    )
    @patch(
        "resources.management.commands.process_extracted_content."
        "claim_pending_extractions"
    )
    def test_processes_pending_jobs(
        self,
        mock_claim,
        mock_process,
    ):
        mock_process.return_value = True

        resource = DigitalResource.objects.create(
            title="Test resource",
            created_by=self.user,
            status=DigitalResource.Status.DRAFT,
            access_policy=DigitalResource.AccessPolicy.PUBLIC,
        )

        extracted = ExtractedContent.objects.create(
            resource=resource,
            file_hash="a" * 64,
            status=ExtractedContent.Status.PENDING,
        )

        mock_claim.return_value = [
            (
                resource.pk,
                extracted.attempt_id,
                extracted.file_hash,
            )
        ]

        command = Command()
        output = StringIO()
        command.stdout = output
        command.stderr = StringIO()

        processed = command.process_batch(limit=20)

        self.assertEqual(processed, 1)

        mock_claim.assert_called_once_with(limit=20)

        mock_process.assert_called_once_with(
            resource_id=resource.pk,
            attempt_id=extracted.attempt_id,
            file_hash=extracted.file_hash,
        )

        self.assertIn("extraction completed", output.getvalue())

    @patch(
        "resources.management.commands.process_extracted_content."
        "claim_pending_extractions"
    )
    def test_empty_queue_processes_nothing(self, mock_claim):
        mock_claim.return_value = []

        command = Command()
        command.stdout = StringIO()
        command.stderr = StringIO()

        processed = command.process_batch(limit=20)

        self.assertEqual(processed, 0)
        mock_claim.assert_called_once_with(limit=20)

    def test_rejects_invalid_limit(self):
        with self.assertRaises(CommandError):
            call_command(
                "process_extracted_content",
                once=True,
                limit=0,
                stdout=StringIO(),
            )
