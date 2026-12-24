from rest_framework.views import exception_handler

DEFAULT_CODES = {
    401: "not_authenticated",
    403: "permission_denied",
    404: "not_found",
    405: "method_not_allowed",
    429: "throttled",
}


def api_exception_handler(exc, context):
    """به خطاهای دارای detail، فیلد code اضافه می‌کند (بدون تغییر بقیه‌ی قالب)."""
    response = exception_handler(exc, context)
    if (
        response is not None
        and isinstance(response.data, dict)
        and "detail" in response.data
        and "code" not in response.data
    ):
        codes = exc.get_codes() if hasattr(exc, "get_codes") else None
        if isinstance(codes, str):
            response.data["code"] = codes
        else:
            response.data["code"] = DEFAULT_CODES.get(response.status_code, "error")
    return response