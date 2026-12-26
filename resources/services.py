
import hashlib

from django.core.exceptions import ValidationError

from .models import DigitalResource
from .validators import validate_resource_file


def calculate_file_hash(uploaded_file):
    """
    Calculate the SHA-256 hash of an uploaded file.
    """

    sha256 = hashlib.sha256()

    uploaded_file.seek(0)

    for chunk in uploaded_file.chunks():
        sha256.update(chunk)

    uploaded_file.seek(0)

    return sha256.hexdigest()


def save_resource_file(
    resource,
    uploaded_file,
    exclude_resource_id=None,
):
    """
    Validate an uploaded file, prevent duplicate uploads,
    calculate its SHA-256 hash, and attach it to a resource.

    exclude_resource_id allows the current resource to keep
    its own file hash when replacing its file.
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

    resource.file_hash = file_hash
    resource.file_size = uploaded_file.size

    uploaded_file.seek(0)

    extension = uploaded_file.name.rsplit(".", 1)[-1].lower()

    resource.file_type = extension

    resource.file_path.save(
        uploaded_file.name,
        uploaded_file,
        save=False,
    )

    return resource.file_path.name
