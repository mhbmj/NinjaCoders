import re
from datetime import datetime, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.core.cache import cache
from django.urls import reverse
from rest_framework.test import APITestCase

from audit.models import AuditLog

OLD = "OldSecret-482"
NEW = "NewSecret-917"


class PasswordResetTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.user = get_user_model().objects.create_user("reader", "reader@example.org", OLD)

    def request_link(self, email="reader@example.org"):
        return self.client.post(reverse("auth-password-reset"), {"email": email}, format="json")

    def link_parts(self):
        match = re.search(r"/reset-password#uid=([^&]+)&token=(\S+)", mail.outbox[-1].body)
        return {"uid": match[1], "token": match[2]}

    def confirm(self, parts, password=NEW, repeat=None):
        body = {**parts, "new_password": password, "confirm_password": repeat or password}
        return self.client.post(reverse("auth-password-reset-confirm"), body, format="json")

    def login(self, password):
        return self.client.post(
            reverse("auth-login"), {"username": "reader", "password": password}, format="json"
        )

    def test_same_response_for_known_and_unknown_email(self):
        known, unknown = self.request_link("READER@example.org"), self.request_link("no@example.org")
        self.assertEqual((known.status_code, known.data), (200, unknown.data))
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["reader@example.org"])

    def test_blocked_account_gets_no_link(self):
        self.user.account_status = "blocked"
        self.user.save()
        self.assertEqual(self.request_link().status_code, 200)
        self.assertEqual(mail.outbox, [])

    def test_requests_are_limited_per_email(self):
        for email in ("reader@example.org", "no@example.org"):
            cache.clear()
            codes = [self.request_link(email).status_code for _ in range(4)]
            self.assertEqual(codes, [200, 200, 200, 429])

    def test_new_password_works_and_old_sessions_end(self):
        tokens = self.login(OLD).data
        self.request_link()
        parts = self.link_parts()
        self.assertEqual(self.confirm(parts).status_code, 200)
        self.assertEqual(self.login(OLD).status_code, 401)
        self.assertEqual(self.login(NEW).status_code, 200)
        me = self.client.get(reverse("auth-me"), headers={"Authorization": f"Bearer {tokens['access']}"})
        self.assertEqual(me.status_code, 401)
        refresh = self.client.post(reverse("auth-token-refresh"), {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(refresh.status_code, 401)
        self.assertEqual(AuditLog.objects.filter(action_type="user.password_reset").count(), 1)

    def test_link_works_only_once(self):
        self.request_link()
        parts = self.link_parts()
        self.assertEqual(self.confirm(parts).status_code, 200)
        response = self.confirm(parts, "Another-Secret-55")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["code"], "invalid_or_expired_link")

    def test_expired_and_invalid_links(self):
        self.request_link()
        parts = self.link_parts()
        later = datetime.now() + timedelta(minutes=31)
        with patch.object(default_token_generator, "_now", return_value=later):
            self.assertEqual(self.confirm(parts).data["code"], "invalid_or_expired_link")
        for bad in ({**parts, "token": "wrong"}, {**parts, "uid": "!!"}, {**parts, "uid": "OTk5OTk"}):
            self.assertEqual(self.confirm(bad).data["code"], "invalid_or_expired_link")

    def test_password_rules_do_not_consume_the_link(self):
        self.request_link()
        parts = self.link_parts()
        self.assertIn("new_password", self.confirm(parts, "short1").data)
        self.assertIn("confirm_password", self.confirm(parts, NEW, "different-1").data)
        self.assertEqual(self.confirm(parts).status_code, 200)
