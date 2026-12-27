"""Search only the resources already visible to the caller."""
from collections import defaultdict

from django.db.models import Case, F, IntegerField, Q, Value, When
from django.db.models.functions import Lower, Replace
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from .models import Category, DigitalResource


class CatalogQuery(serializers.Serializer):
    search = serializers.CharField(required=False, allow_blank=True, max_length=255)
    status = serializers.ChoiceField(DigitalResource.Status.values, required=False)
    language = serializers.ListField(child=serializers.RegexField(r"^[A-Za-z-]{1,10}$"), required=False)
    file_type = serializers.ListField(
        child=serializers.ChoiceField(DigitalResource.FileType.values), required=False
    )
    access_policy = serializers.ListField(
        child=serializers.ChoiceField(DigitalResource.AccessPolicy.values), required=False
    )
    calendar_type = serializers.ChoiceField(DigitalResource.Calendar.values, required=False)
    year_from = serializers.IntegerField(min_value=1000, max_value=9999, required=False)
    year_to = serializers.IntegerField(min_value=1000, max_value=9999, required=False)
    sort = serializers.ChoiceField(
        ["relevance", "title", "publication_date", "created_at"], required=False
    )
    page = serializers.IntegerField(min_value=1, max_value=2147483647, required=False)
    page_size = serializers.IntegerField(min_value=1, required=False)

    def get_fields(self):
        fields = super().get_fields()
        for key in ("category", "tag", "collection"):
            fields[key] = serializers.ListField(
                child=serializers.IntegerField(min_value=1, max_value=2147483647), required=False
            )
        return fields

    def validate(self, attrs):
        if attrs.get("year_from", 0) > attrs.get("year_to", 9999):
            raise ValidationError({"year_to": "سال پایان نباید از سال شروع کمتر باشد."})
        if ("year_from" in attrs or "year_to" in attrs) and "calendar_type" not in attrs:
            raise ValidationError({"calendar_type": "نوع تقویم را انتخاب کنید."})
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
            raise ValidationError({"errors": {key: ["فقط یک مقدار مجاز است."]}})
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


# Apply identical substitutions to input and stored text, without rewriting metadata.
SUBSTITUTIONS = (("ي", "ی"), ("ى", "ی"), ("ك", "ک"), ("\u200c", ""), (" ", ""),
                 ("\t", ""), ("\r", ""), ("\n", ""), ("\u00a0", ""))


def normalized(field):
    expr = Lower(field)
    for old, new in SUBSTITUTIONS:
        expr = Replace(expr, Value(old), Value(new))
    return expr


def search(queryset, term, relations):
    term = term.lower()
    for old, new in SUBSTITUTIONS:
        term = term.replace(old, new)
    if not term:
        return queryset
    queryset = queryset.alias(
        catalog_title=normalized("title"),
        catalog_publisher=normalized("publisher__name"),
    )
    match = Q(catalog_title__contains=term) | Q(catalog_publisher__contains=term)
    match |= Q(isbn__icontains=term)
    # Subqueries keep a book with multiple matching contributors in one row.
    for relation, field in (("authors", "name"), ("translators", "name"), ("tags", "title")):
        if relation in relations:
            hits = DigitalResource.objects.alias(
                catalog_name=normalized(f"{relation}__{field}")
            ).filter(catalog_name__contains=term)
            match |= Q(pk__in=hits.values("pk"))
    return queryset.filter(match).alias(
        relevance=Case(
            When(catalog_title=term, then=0),
            When(catalog_title__startswith=term, then=1),
            When(catalog_title__contains=term, then=2),
            default=3,
        )
    )


def filter_catalog(queryset, params):
    query = parse_query(params)
    relations = {f.name for f in DigitalResource._meta.get_fields() if f.many_to_many}
    if "status" in query:
        queryset = queryset.filter(status=query["status"])
    if "category" in query:
        queryset = queryset.filter(category_id__in=category_tree(query["category"]))
    for key in ("language", "access_policy", "file_type"):
        if key in query:
            queryset = queryset.filter(**{key + "__in": query[key]})
    for key, relation in (("tag", "tags"), ("collection", "collections")):
        if key not in query:
            continue
        if relation not in relations:
            raise ValidationError({"code": "filter_unavailable", "errors": {key: ["این فیلتر هنوز فعال نیست."]}})
        hits = DigitalResource.objects.filter(**{relation + "__pk__in": query[key]})
        queryset = queryset.filter(pk__in=hits.values("pk"))

    if "calendar_type" in query:
        queryset = queryset.filter(calendar_type=query["calendar_type"])
    if "year_from" in query:
        queryset = queryset.filter(publication_year__gte=query["year_from"])
    if "year_to" in query:
        queryset = queryset.filter(publication_year__lte=query["year_to"])

    term = query.get("search", "")
    queryset = search(queryset, term, relations)
    sort = query.get("sort")
    if sort == "publication_date":
        # Order by start of year. Jalali Y begins in March of Gregorian Y+621,
        # after January of that year. Unknown calendars sort last.
        start = Case(
            When(calendar_type="gregorian", then=F("publication_year") * 2),
            When(calendar_type="jalali", then=(F("publication_year") + 621) * 2 + 1),
            output_field=IntegerField(),
        )
        return queryset.order_by(start.desc(nulls_last=True), "pk")
    if sort == "created_at":
        return queryset.order_by("-created_at", "pk")
    if sort == "title":
        return queryset.order_by(normalized("title").asc(nulls_last=True), "pk")
    if "relevance" in queryset.query.annotations:
        return queryset.order_by("relevance", "pk")
    return queryset.order_by("pk")
