from django.urls import path

from .reports import audit_logs, popular_resources, summary

urlpatterns = [
    path("reports/summary/", summary, name="report-summary"),
    path("reports/popular-resources/", popular_resources, name="report-popular-resources"),
    path("audit-logs/", audit_logs, name="audit-log-list"),
]
