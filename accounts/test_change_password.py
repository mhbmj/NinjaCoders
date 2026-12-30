from unittest.mock import patch

from django.core.cache import cache
from django.urls import reverse
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .tests import PASSWORD, create_user
from .views import ChangePasswordThrottle


class ChangePasswordTests(APITestCase):
    def setUp(self):
        self.user = create_user("sara")
        self.url = reverse("auth-change-password")
        self.current = self.login("sara", PASSWORD).data
        self.data = {
            "current_password": PASSWORD,
            "new_password": "PearForest-897",
            "confirm_password": "PearForest-897",
        }
        key = ChangePasswordThrottle.cache_format % {
            "scope": ChangePasswordThrottle.scope, "ident": self.user.pk,
        }
        cache.delete(key)
        self.addCleanup(cache.delete, key)

    def login(self, username, password):
        return self.client.post(reverse("auth-login"), {"username": username, "password": password}, format="json")

    def change(self, **fields):
        return self.client.post(self.url, {**self.data, **fields}, format="json",
                                HTTP_AUTHORIZATION="Bearer " + self.current["access"])

    def assert_session(self, pair, expected):
        me = self.client.get(reverse("auth-me"), HTTP_AUTHORIZATION="Bearer " + pair["access"])
        self.assertEqual(me.status_code, expected)
        refreshed = self.client.post(reverse("auth-token-refresh"), {"refresh": pair["refresh"]}, format="json")
        self.assertEqual(refreshed.status_code, expected)
        if expected == 200:
            response = self.client.get(reverse("auth-me"), HTTP_AUTHORIZATION="Bearer " + refreshed.data["access"])
            self.assertEqual(response.status_code, 200)

    def test_change_replaces_current_pair_and_revokes_all_previous_pairs_for_this_user_only(self):
        other_device = self.login("sara", PASSWORD).data
        create_user("other")
        unrelated = self.login("other", PASSWORD).data
        legacy = RefreshToken.for_user(self.user)
        previous = {"access": str(legacy.access_token), "refresh": str(legacy)}
        self.assert_session(previous, 200)
        result = self.change()
        self.assertEqual(result.status_code, 200)
        self.assertIn("no-store", result["Cache-Control"])
        self.assertEqual(set(result.data), {"access", "refresh"})
        for pair in (self.current, other_device, previous):
            self.assert_session(pair, 401)
        self.assertEqual(self.change().status_code, 401)
        self.assert_session(result.data, 200)
        self.assert_session(unrelated, 200)
        self.assertEqual(self.login("sara", PASSWORD).status_code, 401)
        self.assert_session(self.login("sara", self.data["new_password"]).data, 200)

    def test_invalid_password_does_not_change_credentials_or_sessions(self):
        for field, value in (("current_password", "wrong"), ("new_password", PASSWORD),
                             ("new_password", "x1"), ("new_password", "lettersOnly"),
                             ("confirm_password", "different")):
            changes = {field: value}
            if field == "new_password":
                changes["confirm_password"] = value
            result = self.change(**changes)
            self.assertEqual(result.status_code, 400)
            self.assertIn(field, result.data)
        self.assert_session(self.current, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(PASSWORD))
        self.assertEqual(self.user.session_version, 0)

    def test_rate_limit(self):
        for _ in range(5):
            self.assertEqual(self.change(current_password="wrong").status_code, 400)
        self.assertEqual(self.change().status_code, 429)
        self.assert_session(self.current, 200)

    def test_requires_active_account(self):
        self.assertEqual(self.client.post(self.url, self.data, format="json").status_code, 401)
        self.user.account_status = "blocked"
        self.user.save(update_fields=["account_status"])
        self.assertEqual(self.change().status_code, 403)
        self.assert_session(self.current, 403)

    def test_token_issue_failure_rolls_back_password_and_revocation(self):
        with patch("accounts.views.CustomTokenObtainPairSerializer.get_token", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.change()
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(PASSWORD))
        self.assert_session(self.current, 200)
