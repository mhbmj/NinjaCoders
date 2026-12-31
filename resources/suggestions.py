
"""Generate search suggestions from resources visible to the caller."""

from .search_normalization import normalize_term


MAX_CANDIDATES_PER_SOURCE = 5000
DEFAULT_SUGGESTION_LIMIT = 10
MAX_QUERY_LENGTH = 255


def levenshtein_distance(first, second):
    """Return the minimum number of edits between two strings."""
    if first == second:
        return 0

    if len(first) < len(second):
        first, second = second, first

    if not second:
        return len(first)

    previous_row = list(range(len(second) + 1))

    for first_index, first_char in enumerate(first):
        current_row = [first_index + 1]

        for second_index, second_char in enumerate(second):
            insertions = current_row[second_index] + 1
            deletions = previous_row[second_index + 1] + 1
            substitutions = (
                previous_row[second_index]
                + (first_char != second_char)
            )

            current_row.append(
                min(insertions, deletions, substitutions)
            )

        previous_row = current_row

    return previous_row[-1]


def correction_threshold(term):
    """Return the maximum acceptable edit distance."""
    length = len(term)

    if length < 4:
        return 0

    if length <= 7:
        return 1

    return 2


def clean_candidate(value):
    """Normalize candidate text and reject invalid values."""
    if not isinstance(value, str):
        return None

    value = value.strip()

    if not value:
        return None

    if len(value) > MAX_QUERY_LENGTH:
        return None

    return value


def collect_candidates(queryset):
    """
    Collect suggestion candidates only from the supplied resource queryset.

    The queryset must already contain the caller's access restrictions.
    """
    candidates = []

    titles = (
        queryset
        .order_by()
        .values_list("title", flat=True)
        .distinct()[:MAX_CANDIDATES_PER_SOURCE]
    )

    for title in titles:
        value = clean_candidate(title)

        if value:
            candidates.append({
                "text": value,
                "type": "title",
            })

    authors = (
        queryset
        .order_by()
        .values_list("authors__name", flat=True)
        .distinct()[:MAX_CANDIDATES_PER_SOURCE]
    )

    translators = (
        queryset
        .order_by()
        .values_list("translators__name", flat=True)
        .distinct()[:MAX_CANDIDATES_PER_SOURCE]
    )

    for name in list(authors) + list(translators):
        value = clean_candidate(name)

        if value:
            candidates.append({
                "text": value,
                "type": "author",
            })

    keyword_rows = (
        queryset
        .order_by()
        .values_list("keywords", flat=True)
        .distinct()[:MAX_CANDIDATES_PER_SOURCE]
    )

    for keywords in keyword_rows:
        if not isinstance(keywords, list):
            continue

        for keyword in keywords:
            value = clean_candidate(keyword)

            if value:
                candidates.append({
                    "text": value,
                    "type": "keyword",
                })

    # Remove duplicate normalized values while preserving
    # the first candidate and its source type.
    unique_candidates = []
    seen = set()

    for candidate in candidates:
        normalized = normalize_term(candidate["text"])

        if not normalized or normalized in seen:
            continue

        seen.add(normalized)
        unique_candidates.append(candidate)

    return unique_candidates


def get_search_suggestions(
    queryset,
    query,
    limit=DEFAULT_SUGGESTION_LIMIT,
):
    """
    Return matching suggestions and an optional spelling correction.

    Only candidates from the supplied queryset are considered.
    """
    if not isinstance(query, str):
        return {
            "suggestions": [],
            "correction": None,
        }

    original_query = query.strip()

    if not original_query or len(original_query) > MAX_QUERY_LENGTH:
        return {
            "suggestions": [],
            "correction": None,
        }

    normalized_query = normalize_term(original_query)

    if not normalized_query:
        return {
            "suggestions": [],
            "correction": None,
        }

    try:
        limit = int(limit)
    except (TypeError, ValueError):
        limit = DEFAULT_SUGGESTION_LIMIT

    limit = max(1, min(limit, DEFAULT_SUGGESTION_LIMIT))

    candidates = collect_candidates(queryset)

    suggestions = []

    for candidate in candidates:
        normalized_candidate = normalize_term(candidate["text"])

        if normalized_query in normalized_candidate:
            suggestions.append(candidate)

    suggestions.sort(
        key=lambda item: (
            0 if normalize_term(item["text"]).startswith(
                normalized_query
            ) else 1,
            len(item["text"]),
            item["text"].casefold(),
        )
    )

    suggestions = suggestions[:limit]

    correction = None

    # Do not suggest spelling corrections for very short queries.
    if len(normalized_query) >= 4:
        threshold = correction_threshold(normalized_query)
        best_candidate = None
        best_distance = threshold + 1

        for candidate in candidates:
            normalized_candidate = normalize_term(candidate["text"])

            if abs(len(normalized_candidate) - len(normalized_query)) > threshold:
                continue

            distance = levenshtein_distance(
                normalized_query,
                normalized_candidate,
            )

            if distance == 0:
                best_candidate = None
                break
            if distance < best_distance:
                best_distance = distance
                best_candidate = candidate

            elif (
                distance == best_distance
                and best_candidate is not None
                and len(normalized_candidate)
                < len(normalize_term(best_candidate["text"]))
            ):
                best_candidate = candidate

        if (
            best_candidate is not None
            and best_distance <= threshold
            and normalize_term(best_candidate["text"])
            != normalized_query
        ):
            correction = {
                "original": original_query,
                "suggested": best_candidate["text"],
            }

    return {
        "suggestions": suggestions,
        "correction": correction,
    }
