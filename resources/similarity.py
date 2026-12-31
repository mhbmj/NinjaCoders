"""Advisory duplicate checks for library staff. File uniqueness remains mandatory."""
import re

from django.db.models import Value
from rest_framework import serializers
from rest_framework.exceptions import APIException

from .search_normalization import normalized
from .models import DigitalResource
from .services import calculate_file_hash


class SimilarResource(APIException):
    status_code = 409
    default_code = "similar_resource"


def isbn_pattern(value):
    # Compare digits across Latin, Arabic and Persian input, allowing separators
    # in either stored or incoming ISBNs. Keep leading zeros and the ISBN-10 X.
    chars = []
    for char in value or "":
        if char.isspace() or char in "-‐‑–—":
            continue
        if char.isdecimal():
            n = int(char)
            chars.append(f"[{n}{chr(0x660 + n)}{chr(0x6F0 + n)}]")
        else:
            chars.append(re.escape(char))
    if not chars:
        return None
    gap = r"[\s‐‑–—-]*"
    return "^" + gap + gap.join(chars) + gap + "$"


def check_similarity(attrs, *, instance=None):
    """Check only submitted metadata. An unrelated edit must not prompt again."""
    if attrs.get("confirm_similar"):
        return
    others = DigitalResource.objects.all()
    if instance is not None:
        others = others.exclude(pk=instance.pk)

    matches = []
    title = attrs.get("title")
    if title and title != getattr(instance, "title", None):
        if others.alias(title_key=normalized("title")).filter(title_key=normalized(Value(title))).exists():
            matches.append("title")

    isbn = attrs.get("isbn")
    if isbn and isbn != getattr(instance, "isbn", None):
        pattern = isbn_pattern(isbn)
        if pattern and others.filter(isbn__iregex=pattern).exists():
            matches.append("isbn")

    if not matches:
        return
    upload = attrs.get("file_path")
    if upload and others.filter(file_hash=calculate_file_hash(upload)).exists():
        # A confirmation cannot resolve a duplicate file. Use the normal file error.
        raise serializers.ValidationError({"file_path": ["This file has already been uploaded."]})
    raise SimilarResource({
        "code": "similar_resource",
        "detail": "منبعی با مشخصات مشابه وجود دارد. ادامه می‌دهید؟",
        "matches": matches,
    })
