
import hashlib
import logging

from django.core.exceptions import ValidationError

from .models import DigitalResource
from .validators import validate_resource_file


logger = logging.getLogger(__name__)


def calculate_file_hash(uploaded_file):
    """Calculate the SHA-256 hash of an uploaded file."""
    sha256 = hashlib.sha256()

    uploaded_file.seek(0)

    for chunk in uploaded_file.chunks():
        sha256.update(chunk)

    uploaded_file.seek(0)

    return sha256.hexdigest()


def _delete_partial_file(storage, name):
    """Best-effort cleanup for a file partially written by storage."""
    if not storage or not name:
        return

    try:
        storage.delete(name)
    except Exception:
        logger.exception(
            "Failed to clean up partially stored resource file: %s",
            name,
        )


def save_resource_file(
    resource,
    uploaded_file,
    exclude_resource_id=None,
):
    """
    Validate an uploaded file, prevent duplicate uploads,
    calculate its SHA-256 hash, and attach it to a resource.

    The generated storage name is retained before saving so a
    partially written file can be removed if storage raises an error.
    """

    validate_resource_file(uploaded_file)

    file_hash = calculate_file_hash(uploaded_file)

    existing_resources = DigitalResource.objects.filter(
        file_hash=file_hash
    )

    if exclude_resource_id is not None:
        existing_resources = existing_resources.exclude(
            pk=exclude_resource_id
        )

    if existing_resources.exists():
        raise ValidationError(
            "This file has already been uploaded."
        )

    field_file = resource.file_path
    file_field = field_file.field
    storage = field_file.storage

    # Generate the final upload path before calling storage.save().
    generated_name = file_field.generate_filename(
        resource,
        uploaded_file.name,
    )

    uploaded_file.seek(0)

    try:
        saved_name = storage.save(
            generated_name,
            uploaded_file,
            max_length=file_field.max_length,
        )
    except Exception:
        # Storage may have written the file before raising an error.
        _delete_partial_file(storage, generated_name)
        raise

    # Update the model only after storage confirms a successful save.
    field_file.name = saved_name
    field_file._committed = True

    resource.file_hash = file_hash
    resource.file_size = uploaded_file.size
    resource.file_type = uploaded_file.name.rsplit(
        ".",
        1,
    )[-1].lower()

    return saved_name
