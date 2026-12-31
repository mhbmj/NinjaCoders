
"""Search only the resources already visible to the caller."""

import unicodedata
from collections import defaultdict

from django.db.models import (
    Case,
    F,
    IntegerField,
    Q,
    TextField,
    Value,
    When,
)
from django.db.models.functions import Cast, Lower, Replace
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from access.services import ONLINE_READ, accessible_resources

from .models import Category, DigitalResource, ExtractedContent


class CatalogQuery(serializers.Serializer):
    search = serializers.CharField(required=False, allow_blank=True, max_length=255)
    status = serializers.ChoiceField(DigitalResource.Status.values, required=False)
    language = serializers.ListField(
        child=serializers.RegexField(r"^[A-Za-z-]{1,10}$"),
        required=False,
    )
    file_type = serializers.ListField(
        child=serializers.ChoiceField(DigitalResource.FileType.values),
        required=False,
    )
    access_policy = serializers.ListField(
        child=serializers.ChoiceField(DigitalResource.AccessPolicy.values),
        required=False,
    )
    calendar_type = serializers.ChoiceField(
        DigitalResource.Calendar.choices,
        required=False,
    )
    year_from = serializers.IntegerField(min_value=1000, max_value=9999, required=False)
    year_to = serializers.IntegerField(min_value=1000, max_value=9999, required=False)
    sort = serializers.ChoiceField(
        ["relevance", "title", "publication_date", "created_at"],
        required=False,
    )
    page = serializers.IntegerField(min_value=1, max_value=2147483647, required=False)
    page_size = serializers.IntegerField(min_value=1, required=False)

    def get_fields(self):
        fields = super().get_fields()

        for key in ("category", "tag", "collection"):
            fields[key] = serializers.ListField(
                child=serializers.IntegerField(min_value=1, max_value=2147483647),
                required=False,
            )

        return fields

    def validate(self, attrs):
        if attrs.get("year_from", 0) > attrs.get("year_to", 9999):
            raise ValidationError(
                {"year_to": "سال پایان نباید از سال شروع کمتر باشد."}
            )

        if (
            ("year_from" in attrs or "year_to" in attrs)
            and "calendar_type" not in attrs
        ):
            raise ValidationError(
                {"calendar_type": "نوع تقویم را انتخاب کنید."}
            )

        return attrs


def parse_query(params):
    # Repeated keys are alternatives only for list fields.
    query = CatalogQuery()
    values = {}

    for key, field in query.fields.items():
        if key not in params:
            continue

        items = params.getlist(key)

        if isinstance(field, serializers.ListField):
            values[key] = list(dict.fromkeys(items))
        elif len(items) == 1:
            values[key] = items[0]
        else:
            raise ValidationError(
                {"errors": {key: ["فقط یک مقدار مجاز است."]}}
            )

    validated = CatalogQuery(data=values)

    if not validated.is_valid():
        raise ValidationError({"errors": validated.errors})

    return validated.validated_data


def category_tree(ids):
    children = defaultdict(list)

    for pk, parent in Category.objects.values_list("pk", "parent_id"):
        children[parent].append(pk)

    seen = set(ids)
    pending = list(seen)

    while pending:
        for child in children[pending.pop()]:
            if child not in seen:
                pending.append(child)
                seen.add(child)

    return seen


SUBSTITUTIONS = (
    ("ي", "ی"),
    ("ى", "ی"),
    ("ك", "ک"),
    ("\u200c", ""),
    (" ", ""),
    ("\t", ""),
    ("\r", ""),
    ("\n", ""),
    ("\u00a0", ""),
)

DIACRITICS = (
    "\u064b", "\u064c", "\u064d", "\u064e", "\u064f",
    "\u0650", "\u0651", "\u0652", "\u0653", "\u0654",
    "\u0655", "\u0656", "\u0657", "\u0658", "\u0670",
    "\u06d6", "\u06d7", "\u06d8", "\u06d9", "\u06da",
    "\u06db", "\u06dc", "\u06df", "\u06e0", "\u06e1",
    "\u06e2", "\u06e3", "\u06e4", "\u06e7", "\u06e8",
    "\u06ea", "\u06eb", "\u06ec", "\u06ed",
)


def normalize_term(value):
    """Normalize user input without changing stored metadata."""
    value = unicodedata.normalize("NFC", str(value)).lower()

    value = "".join(
        character
        for character in value
        if character not in DIACRITICS
    )

    for old, new in SUBSTITUTIONS:
        value = value.replace(old, new)

    return value


def normalized(field):
    """Build a database text expression with an explicit output type."""
    expr = Cast(F(field), output_field=TextField())
    expr = Lower(expr, output_field=TextField())

    for mark in DIACRITICS:
        expr = Replace(
            expr,
            Value(mark, output_field=TextField()),
            Value("", output_field=TextField()),
            output_field=TextField(),
        )

    for old, new in SUBSTITUTIONS:
        expr = Replace(
            expr,
            Value(old, output_field=TextField()),
            Value(new, output_field=TextField()),
            output_field=TextField(),
        )

    return expr


def search(queryset, term, user):
    term = normalize_term(term)

    if not term:
        return queryset

    queryset = queryset.alias(
        catalog_title=normalized("title"),
        catalog_publisher=normalized("publisher__name"),
        catalog_summary=normalized("summary"),
        catalog_description=normalized("description"),
        catalog_keywords=normalized("keywords"),
    )

    # Search author and translator names through subqueries.
    # This avoids duplicate resources when multiple relations match.
    author_hits = (
        DigitalResource.objects
        .alias(catalog_name=normalized("authors__name"))
        .filter(catalog_name__contains=term)
        .values("pk")
    )

    translator_hits = (
        DigitalResource.objects
        .alias(catalog_name=normalized("translators__name"))
        .filter(catalog_name__contains=term)
        .values("pk")
    )

    author_match = (
        Q(pk__in=author_hits)
        | Q(pk__in=translator_hits)
    )

    # Search tags using subqueries to avoid duplicate resources.
    tag_hits = (
        DigitalResource.objects
        .alias(
            catalog_tag_title=normalized("tags__title"),
            catalog_tag_slug=normalized("tags__slug"),
        )
        .filter(
            Q(catalog_tag_title__contains=term)
            | Q(catalog_tag_slug__contains=term)
        )
        .values("pk")
    )

    # Search metadata visible through VIEW_METADATA.
    metadata_match = (
        Q(catalog_title__contains=term)
        | Q(catalog_publisher__contains=term)
        | Q(catalog_summary__contains=term)
        | Q(catalog_description__contains=term)
        | Q(catalog_keywords__contains=term)
        | Q(isbn__icontains=term)
        | author_match
        | Q(pk__in=tag_hits)
    )

    # Extracted content requires ONLINE_READ in addition to
    # the visibility already applied to the incoming queryset.
    readable_queryset = accessible_resources(
        user,
        queryset,
        ONLINE_READ,
    )

    content_hits = (
        readable_queryset
        .filter(
            extracted_content__status=ExtractedContent.Status.READY,
            extracted_content__file_hash=F("file_hash"),
        )
        .alias(
            catalog_content=normalized("extracted_content__content"),
        )
        .filter(catalog_content__contains=term)
        .values("pk")
    )

    match = metadata_match | Q(pk__in=content_hits)

    return queryset.filter(match).alias(
        relevance=Case(
            # Highest priority: title.
            When(catalog_title=term, then=0),
            When(catalog_title__startswith=term, then=1),
            When(catalog_title__contains=term, then=2),

            # Author and translator matches.
            When(author_match, then=3),

            # Publisher and ISBN matches.
            When(catalog_publisher__contains=term, then=4),
            When(isbn__icontains=term, then=4),

            # Summary has higher priority than keywords.
            When(catalog_summary__contains=term, then=5),
            When(catalog_keywords__contains=term, then=6),

            # Extracted text.
            When(pk__in=content_hits, then=8),

            # Tags and remaining matches.
            default=9,
            output_field=IntegerField(),
        )
    )


def filter_catalog(queryset, params, *, manager=False, user=None):
    query = parse_query(params)

    if "status" in query:
        queryset = queryset.filter(status=query["status"])

    if "category" in query:
        queryset = queryset.filter(
            category_id__in=category_tree(query["category"])
        )

    if "access_policy" in query:
        queryset = queryset.filter(
            effective_policy__in=query["access_policy"]
        )

    for key in ("language", "file_type"):
        if key in query:
            queryset = queryset.filter(**{key + "__in": query[key]})

    for key, relation in (
        ("tag", "tags"),
        ("collection", "collections"),
    ):
        if key not in query:
            continue

        criteria = {relation + "__pk__in": query[key]}

        if key == "collection" and not manager:
            criteria["collections__is_confidential"] = False

        hits = DigitalResource.objects.filter(**criteria)
        queryset = queryset.filter(pk__in=hits.values("pk"))

    if "calendar_type" in query:
        queryset = queryset.filter(calendar_type=query["calendar_type"])

    if "year_from" in query:
        queryset = queryset.filter(
            publication_year__gte=query["year_from"]
        )

    if "year_to" in query:
        queryset = queryset.filter(
            publication_year__lte=query["year_to"]
        )

    term = query.get("search", "")
    queryset = search(queryset, term, user)

    sort = query.get("sort")

    if sort == "publication_date":
        start = Case(
            When(
                calendar_type="gregorian",
                then=F("publication_year") * 2,
            ),
            When(
                calendar_type="jalali",
                then=(F("publication_year") + 621) * 2 + 1,
            ),
            output_field=IntegerField(),
        )

        return queryset.order_by(start.desc(nulls_last=True), "pk")

    if sort == "created_at":
        return queryset.order_by("-created_at", "pk")

    if sort == "title":
        return queryset.order_by(
            normalized("title").asc(nulls_last=True),
            "pk",
        )

    if "relevance" in queryset.query.annotations:
        return queryset.order_by("relevance", "pk")

    return queryset.order_by("pk")
