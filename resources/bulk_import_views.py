
import csv
import hashlib
import io
import logging
import os

from django.db import IntegrityError, transaction

from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.models import record_action

from .models import DigitalResource, ResourceImportBatch
from .serializers import ResourceSerializer
from .services import calculate_file_hash
from .similarity import check_similarity, SimilarResource
from .views import can_manage_resources


logger = logging.getLogger(__name__)

MAX_IMPORT_ROWS = 500
MAX_MANIFEST_SIZE = 10 * 1024 * 1024

MULTI_VALUE_FIELDS = (
    "authors",
    "translators",
    "tags",
    "collections",
)

INTEGER_FIELDS = (
    "category",
    "publisher",
    "publication_year",
    "page_count",
)


def _read_manifest(upload):
    """Read CSV or XLSX rows as dictionaries."""
    name = os.path.basename(upload.name).lower()
    raw = upload.read()
    upload.seek(0)

    if len(raw) > MAX_MANIFEST_SIZE:
        raise ValidationError(
            {"manifest": "Manifest file exceeds the 10 MB limit."}
        )

    if name.endswith(".csv"):
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ValidationError(
                {"manifest": "CSV must use UTF-8 encoding."}
            )

        reader = csv.DictReader(io.StringIO(text))

        if not reader.fieldnames:
            raise ValidationError(
                {"manifest": "CSV has no header row."}
            )

        if len(reader.fieldnames) != len(set(reader.fieldnames)):
            raise ValidationError(
                {"manifest": "CSV contains duplicate column names."}
            )

        rows = list(reader)

    elif name.endswith(".xlsx"):
        try:
            from openpyxl import load_workbook
        except ImportError:
            raise ValidationError(
                {
                    "manifest": (
                        "Excel support is unavailable. "
                        "Install openpyxl first."
                    )
                }
            )

        workbook = None

        try:
            workbook = load_workbook(
                io.BytesIO(raw),
                read_only=True,
                data_only=True,
            )

            sheet = workbook.active
            values = sheet.iter_rows(values_only=True)
            header_values = next(values, None)

            if not header_values:
                raise ValidationError(
                    {"manifest": "Excel sheet has no header row."}
                )

            headers = [
                str(value).strip() if value is not None else ""
                for value in header_values
            ]

            if not any(headers):
                raise ValidationError(
                    {"manifest": "Excel header row is empty."}
                )

            if len(headers) != len(set(headers)):
                raise ValidationError(
                    {"manifest": "Excel contains duplicate column names."}
                )

            rows = []

            for row in values:
                if not any(value is not None for value in row):
                    continue

                if len(row) > len(headers):
                    raise ValidationError(
                        {
                            "manifest": (
                                "An Excel row contains more values "
                                "than the header."
                            )
                        }
                    )

                padded_row = tuple(row) + (None,) * (
                    len(headers) - len(row)
                )
                rows.append(dict(zip(headers, padded_row)))

        except ValidationError:
            raise
        except Exception:
            raise ValidationError(
                {"manifest": "Excel file could not be read."}
            )
        finally:
            if workbook is not None:
                workbook.close()

    else:
        raise ValidationError(
            {"manifest": "Only CSV and XLSX files are supported."}
        )

    if len(rows) > MAX_IMPORT_ROWS:
        raise ValidationError(
            {
                "manifest": (
                    f"A maximum of {MAX_IMPORT_ROWS} rows is allowed."
                )
            }
        )

    return rows, raw


def _clean_value(value):
    if value is None:
        return ""
    return str(value).strip()


def _parse_ids(value, field_name):
    if not value:
        return []

    result = []

    for item in str(value).replace(";", ",").split(","):
        item = item.strip()

        if not item:
            continue

        try:
            result.append(int(item))
        except (TypeError, ValueError):
            raise ValidationError(
                {field_name: f"Invalid ID: {item}"}
            )

    return result


def _build_serializer_data(row, uploaded_file):
    """Convert one manifest row into ResourceSerializer input."""
    data = {}

    for field in (
        "title",
        "language",
        "original_language",
        "access_policy",
        "calendar_type",
        "isbn",
        "description",
        "summary",
    ):
        value = _clean_value(row.get(field))
        if value:
            data[field] = value

    for field in INTEGER_FIELDS:
        value = _clean_value(row.get(field))
        if value:
            try:
                data[field] = int(value)
            except (TypeError, ValueError):
                raise ValidationError(
                    {field: "This field must contain an integer."}
                )

    for field in MULTI_VALUE_FIELDS:
        data[field] = _parse_ids(row.get(field), field)

    keywords = _clean_value(row.get("keywords"))
    data["keywords"] = [
        item.strip()
        for item in keywords.replace(";", ",").split(",")
        if item.strip()
    ]

    data["file_path"] = uploaded_file
    data["status"] = DigitalResource.Status.DRAFT
    data["confirm_similar"] = True

    return data


def _fingerprint(raw_manifest, uploaded_files):
    """Build a fingerprint from manifest content and attached files."""
    digest = hashlib.sha256()
    digest.update(raw_manifest)

    file_data = []

    for uploaded_file in uploaded_files:
        uploaded_file.seek(0)
        file_hash = calculate_file_hash(uploaded_file)
        file_name = os.path.basename(uploaded_file.name).casefold()
        file_data.append((file_name, file_hash))

    for file_name, file_hash in sorted(file_data):
        digest.update(file_name.encode("utf-8"))
        digest.update(file_hash.encode("ascii"))

    return digest.hexdigest()


def _get_file_mapping(uploaded_files):
    mapping = {}

    for uploaded_file in uploaded_files:
        file_name = os.path.basename(uploaded_file.name)

        if not file_name or file_name != uploaded_file.name:
            raise ValidationError(
                {"files": "File names must not contain directory paths."}
            )

        key = file_name.casefold()

        if key in mapping:
            raise ValidationError(
                {"files": f"Duplicate attached filename: {file_name}"}
            )

        mapping[key] = uploaded_file

    return mapping


def _similarity_warnings(data):
    """Return advisory title and ISBN matches without rejecting the row."""
    attrs = {
        key: value
        for key, value in data.items()
        if key in ("title", "isbn")
    }

    try:
        check_similarity(attrs)
    except SimilarResource as exc:
        detail = exc.detail

        if isinstance(detail, dict):
            return detail.get("matches", [])

        return ["similar_resource"]

    return []


def _save_row_result(batch_id, row_number, result):
    """
    Persist one row result and refresh the batch heartbeat.

    The caller may invoke this inside an existing transaction.
    """
    batch = (
        ResourceImportBatch.objects
        .select_for_update()
        .get(pk=batch_id)
    )

    batch_result = dict(batch.result or {})
    row_results = dict(batch_result.get("row_results", {}))

    row_results[str(row_number)] = result

    ordered_results = [
        row_results[key]
        for key in sorted(row_results, key=int)
    ]

    batch_result["row_results"] = row_results
    batch_result["results"] = ordered_results
    batch_result.pop("summary", None)

    batch.result = batch_result
    batch.save(
        update_fields=[
            "result",
            "updated_at",
        ]
    )


def _reject_row(batch_id, row_number, reason):
    result = {
        "row": row_number,
        "status": "rejected",
        "reason": reason,
    }

    _save_row_result(batch_id, row_number, result)
    return result


def _cleanup_serializer_files(serializer):
    if serializer is None:
        return

    try:
        serializer.cleanup_uploaded_files()
    except Exception:
        logger.exception(
            "Could not clean up uploaded files after row failure."
        )


def _process_row(
    request,
    batch_id,
    row,
    row_number,
    file_mapping,
):
    file_name = _clean_value(row.get("file_name"))

    if not file_name:
        return _reject_row(
            batch_id,
            row_number,
            "file_name is required.",
        )

    if os.path.basename(file_name) != file_name:
        return _reject_row(
            batch_id,
            row_number,
            "file_name must not contain a directory path.",
        )

    uploaded_file = file_mapping.get(file_name.casefold())

    if uploaded_file is None:
        return _reject_row(
            batch_id,
            row_number,
            f"Attached file not found: {file_name}",
        )

    serializer = None

    try:
        uploaded_file.seek(0)
        data = _build_serializer_data(row, uploaded_file)
        warnings = _similarity_warnings(data)

        with transaction.atomic():
            serializer = ResourceSerializer(
                data=data,
                context={"request": request},
            )

            serializer.is_valid(raise_exception=True)
            resource = serializer.save()

            record_action(
                request.user,
                "resource.created",
                resource,
            )

            result = {
                "row": row_number,
                "status": "created",
                "resource_id": resource.pk,
                "title": resource.title,
                "warnings": warnings,
            }

            _save_row_result(
                batch_id,
                row_number,
                result,
            )

        return result

    except (ValidationError, APIException) as exc:
        _cleanup_serializer_files(serializer)

        return _reject_row(
            batch_id,
            row_number,
            exc.detail,
        )

    except Exception:
        _cleanup_serializer_files(serializer)

        logger.exception(
            "Unexpected bulk import error at manifest row %s",
            row_number,
        )

        return _reject_row(
            batch_id,
            row_number,
            "An unexpected error occurred while processing this row.",
        )


def _build_summary(results):
    return {
        "total": len(results),
        "created": sum(
            item["status"] == "created" for item in results
        ),
        "rejected": sum(
            item["status"] == "rejected" for item in results
        ),
        "with_warnings": sum(
            bool(item.get("warnings")) for item in results
        ),
    }


def _claim_import_batch(user, fingerprint):
    """Create a batch or claim a previously failed batch for retry."""
    try:
        with transaction.atomic():
            batch = ResourceImportBatch.objects.create(
                created_by=user,
                fingerprint=fingerprint,
                status=ResourceImportBatch.Status.PROCESSING,
            )

        return batch, "new"

    except IntegrityError:
        pass

    with transaction.atomic():
        batch = (
            ResourceImportBatch.objects
            .select_for_update()
            .filter(
                created_by=user,
                fingerprint=fingerprint,
            )
            .first()
        )

        if batch is None:
            return None, "missing"

        if batch.status == ResourceImportBatch.Status.PROCESSING:
            return batch, "processing"

        if batch.status == ResourceImportBatch.Status.COMPLETED:
            return batch, "completed"

        if batch.status == ResourceImportBatch.Status.FAILED:
            batch.status = ResourceImportBatch.Status.PROCESSING
            batch.save(
                update_fields=[
                    "status",
                    "updated_at",
                ]
            )
            return batch, "retry"

        return batch, "unknown"


def _get_saved_row_results(batch):
    batch_result = batch.result or {}
    return dict(batch_result.get("row_results", {}))


class BulkImportResourcesView(APIView):
    """Import resources independently from a CSV or XLSX manifest."""

    parser_classes = (MultiPartParser, FormParser)

    def post(self, request):
        if not can_manage_resources(request.user):
            return Response(
                {"detail": "You do not have permission to import resources."},
                status=status.HTTP_403_FORBIDDEN,
            )

        manifest = request.FILES.get("manifest")
        uploaded_files = request.FILES.getlist("files")

        if manifest is None:
            return Response(
                {"manifest": "This field is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not uploaded_files:
            return Response(
                {"files": "At least one resource file is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            rows, raw_manifest = _read_manifest(manifest)
            file_mapping = _get_file_mapping(uploaded_files)
            fingerprint = _fingerprint(
                raw_manifest,
                uploaded_files,
            )

        except ValidationError as exc:
            return Response(
                exc.detail,
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not rows:
            return Response(
                {"manifest": "The manifest contains no data rows."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        batch, state = _claim_import_batch(
            request.user,
            fingerprint,
        )

        if state == "missing":
            return Response(
                {"detail": "Could not register this import request."},
                status=status.HTTP_409_CONFLICT,
            )

        if state == "processing":
            return Response(
                {
                    "detail": "This import request is already processing.",
                    "batch_id": batch.pk,
                },
                status=status.HTTP_409_CONFLICT,
            )

        if state == "completed":
            return Response(
                {
                    "batch_id": batch.pk,
                    "replayed": True,
                    "results": batch.result.get("results", []),
                    "summary": batch.result.get("summary", {}),
                },
                status=status.HTTP_200_OK,
            )

        if state not in ("new", "retry"):
            return Response(
                {"detail": "The import batch has an unsupported state."},
                status=status.HTTP_409_CONFLICT,
            )

        try:
            batch.refresh_from_db()
            saved_row_results = _get_saved_row_results(batch)

            for index, row in enumerate(rows, start=2):
                previous_result = saved_row_results.get(str(index))

                if (
                    previous_result
                    and previous_result.get("status") == "created"
                ):
                    continue

                _process_row(
                    request,
                    batch.pk,
                    row,
                    index,
                    file_mapping,
                )

            batch.refresh_from_db()

            result_data = dict(batch.result or {})
            row_results = dict(result_data.get("row_results", {}))

            results = [
                row_results[str(index)]
                for index in range(2, len(rows) + 2)
                if str(index) in row_results
            ]

            summary = _build_summary(results)

            with transaction.atomic():
                locked_batch = (
                    ResourceImportBatch.objects
                    .select_for_update()
                    .get(pk=batch.pk)
                )

                final_result = dict(locked_batch.result or {})
                final_result["results"] = results
                final_result["summary"] = summary

                locked_batch.result = final_result
                locked_batch.status = ResourceImportBatch.Status.COMPLETED
                locked_batch.save(
                    update_fields=[
                        "result",
                        "status",
                        "updated_at",
                    ]
                )

        except Exception:
            logger.exception(
                "Bulk import batch failed. Batch ID: %s",
                batch.pk,
            )

            try:
                ResourceImportBatch.objects.filter(
                    pk=batch.pk,
                    status=ResourceImportBatch.Status.PROCESSING,
                ).update(
                    status=ResourceImportBatch.Status.FAILED,
                )
            except Exception:
                logger.exception(
                    "Could not mark import batch %s as failed.",
                    batch.pk,
                )

            return Response(
                {
                    "detail": "The import batch failed unexpectedly.",
                    "batch_id": batch.pk,
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(
            {
                "batch_id": batch.pk,
                "replayed": state == "retry",
                "results": results,
                "summary": summary,
            },
            status=status.HTTP_200_OK,
        )
