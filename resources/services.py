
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


def save_resource_file(resource, uploaded_file):
    """
    Validate the uploaded file, prevent duplicate uploads,
    calculate its hash, and attach it to the resource.
    """

    validate_resource_file(uploaded_file)

    file_hash = calculate_file_hash(uploaded_file)

    # Check whether this file already exists.
    if DigitalResource.objects.filter(file_hash=file_hash).exists():
        raise ValidationError(
            "This file has already been uploaded."
        )

    # Store file metadata.
    resource.file_hash = file_hash
    resource.file_size = uploaded_file.size

    # Attach the file. Django generates its UUID filename
    # through the upload_to function in models.py.
    uploaded_file.seek(0)

    resource.file_path.save(
        uploaded_file.name,
        uploaded_file,
        save=False
    )

    return resource.file_path.name
