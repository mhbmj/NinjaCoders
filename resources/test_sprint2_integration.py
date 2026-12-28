"""Issue #37: run against Django over HTTP, using only the test DB and temporary media."""
import json
import secrets
from datetime import datetime, timedelta
from io import BytesIO, StringIO
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import ProxyHandler, Request, build_opener

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import LiveServerTestCase, override_settings
from django.test.client import BOUNDARY, MULTIPART_CONTENT, encode_multipart
from PIL import Image

from resources.management.commands.seed_data import create_sample_pdf
from resources.models import DigitalResource


class SprintTwoIntegrationTests(LiveServerTestCase):
    host = "127.0.0.1"

    def setUp(self):
        root = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=root))
        self.http = build_opener(ProxyHandler({}))
        self.tokens = {}
        self.ids = {}
        call_command("seed_data", sprint2=True, stdout=StringIO())
        for role, name in (("ADMIN", "admin"), ("LIBRARIAN", "librarian1"),
                           ("MEMBER", "member1"), ("RESEARCHER", "researcher")):
            user = get_user_model().objects.get(username="seed_" + name)
            password = secrets.token_urlsafe(18)
            user.set_password(password)
            user.save(update_fields=["password"])
            login = self.api(None, "POST", "auth/login/", 200, {
                "username": user.username, "password": password,
            })
            self.tokens[role] = login["access"]
            profile = self.api(role, "GET", "auth/me/", 200)
            self.assertEqual(profile["role"], role)
            self.ids[role] = user.pk

    def api(self, role, method, path, expected, body=None, *, multipart=False, key=None):
        headers = {}
        if role:
            headers["Authorization"] = "Bearer " + self.tokens[role]
        if key:
            headers["Idempotency-Key"] = key
        data = None
        if body is not None:
            headers["Content-Type"] = MULTIPART_CONTENT if multipart else "application/json"
            data = encode_multipart(BOUNDARY, body) if multipart else json.dumps(body).encode()
        request = Request(self.live_server_url + "/api/" + path, data, headers, method=method)
        try:
            response = self.http.open(request, timeout=15)
        except HTTPError as exc:
            response = exc
        with response:
            self.assertEqual(response.status, expected, f"{method} {path}")
            return json.load(response)

    def test_subscription_and_researcher_access(self):
        self.api("MEMBER", "GET", "admin/users/", 403)
        self.api("MEMBER", "GET", "admin/permissions/", 403)
        self.api("MEMBER", "GET", "admin/subscriptions/", 403)
        plan = self.api("MEMBER", "GET", "subscription-plans/", 200)["results"][0]
        path = "admin/subscriptions/"
        sub = self.api("ADMIN", "POST", path, 201, {
            "user_id": self.ids["MEMBER"], "plan_id": plan["id"],
        }, key="activate-37")
        path += f"{sub['id']}/"
        renewed = self.api("ADMIN", "POST", path + "renew/", 200, {}, key="renew-37")
        self.assertEqual(
            datetime.fromisoformat(renewed["end_date"]) - datetime.fromisoformat(sub["end_date"]),
            timedelta(days=plan["duration_days"]),
        )
        current = self.api("MEMBER", "GET", "subscriptions/me/", 200)["subscription"]
        self.assertEqual(current["status"], "active")
        self.assertEqual(current["end_date"], renewed["end_date"])
        book = DigitalResource.objects.get(access_policy="confidential")
        detail = f"resources/{book.pk}/"
        self.api("MEMBER", "GET", detail, 404)
        self.api("ADMIN", "POST", path + "cancel/", 200, {})
        current = self.api("MEMBER", "GET", "subscriptions/me/", 200)["subscription"]
        self.assertEqual(current["status"], "canceled")

        def check_visibility(visible):
            page = self.api("RESEARCHER", "GET", "resources/?search=confidential", 200)
            self.assertEqual(page["count"], int(visible))
            self.assertEqual([item["id"] for item in page["results"]], [book.pk] if visible else [])
            self.api("RESEARCHER", "GET", detail, 200 if visible else 404)

        check_visibility(False)
        grant = self.api("ADMIN", "POST", "admin/permissions/", 201, {
            "user_id": self.ids["RESEARCHER"], "resource_id": book.pk,
            "permission_type": "view_metadata",
        })
        check_visibility(True)
        self.api("ADMIN", "POST", f"admin/permissions/{grant['id']}/revoke/", 200, {})
        check_visibility(False)

    def test_draft_publish_filter_duplicate_and_archive(self):
        role = "LIBRARIAN"
        draft = self.api(role, "POST", "resources/drafts/", 201, {"title": "Sprint37", "language": ""})
        self.assertEqual(draft["status"], "draft")
        url = f"resources/{draft['id']}/"
        self.api("MEMBER", "GET", url, 404)
        failure = self.api(role, "POST", url + "publish/", 400, {"version": draft["version"]})
        self.assertLessEqual({"file_path", "category", "language", "access_policy"}, failure["errors"].keys())
        pdf = create_sample_pdf("Sprint37")
        cover = BytesIO()
        Image.new("RGB", (100, 150), "navy").save(cover, "PNG")
        fields = {
            "language": "fa", "category": DigitalResource.objects.get(title="Sample Book 1").category_id,
            "access_policy": "public",
        }
        updated = self.api(role, "PATCH", url, 200, {
            **fields, "version": draft["version"],
            "file_path": SimpleUploadedFile("book.pdf", pdf, "application/pdf"),
            "cover_image": SimpleUploadedFile("cover.png", cover.getvalue(), "image/png"),
        }, multipart=True)
        published = self.api(role, "POST", url + "publish/", 200, {"version": updated["version"]})
        self.assertEqual(published["status"], "published")
        book = self.api("MEMBER", "GET", url, 200)
        cover_path = urlsplit(book["cover_image"]).path
        with self.http.open(self.live_server_url + cover_path, timeout=15) as result:
            self.assertEqual(result.read(), cover.getvalue())
        duplicate = self.api(role, "POST", "resources/", 400, {
            **fields, "title": "Another title",
            "file_path": SimpleUploadedFile("renamed.pdf", pdf, "application/pdf"),
        }, multipart=True)
        self.assertIn("file_path", duplicate.get("errors", duplicate))
        query = "resources/?search=Sprint37&language=fa&file_type=pdf"
        page = self.api("MEMBER", "GET", query, 200)
        self.assertEqual(page["count"], 1)
        self.assertEqual([row["id"] for row in page["results"]], [draft["id"]])
        for other in (query.replace("=fa", "=en"), query.replace("=pdf", "=epub")):
            self.assertEqual(self.api("MEMBER", "GET", other, 200)["count"], 0)
        self.api(role, "DELETE", url, 200, {"version": published["version"]})
        self.api("MEMBER", "GET", url, 404)
        page = self.api("MEMBER", "GET", query, 200)
        self.assertEqual(page["count"], 0)
        self.assertEqual(page["results"], [])
