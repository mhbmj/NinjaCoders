from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth import authenticate, get_user_model
from django.db import connection, connections
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase, APITransactionTestCase

from .models import LoginFailure


class LoginLockTests(APITestCase):
    password = "Library-Testing-87"

    def setUp(self):
        self.url = reverse("auth-login")
        self.user = get_user_model().objects.create_user(
            "reader", "reader@example.org", self.password
        )

    def login(self, identifier="reader", password="incorrect"):
        return self.client.post(self.url, {"username": identifier, "password": password}, format="json")

    def test_fifth_failure_locks_across_aliases_and_expires_exactly(self):
        now = timezone.now()
        for identifier in ("reader", "READER", self.user.email, self.user.email.upper()):
            self.assertEqual(self.login(identifier).status_code, 401)
        with patch("accounts.backends.timezone.now", return_value=now):
            response = self.login()
            self.assertEqual(response.status_code, 429)
            self.assertEqual(response.data["code"], "login_locked")
            self.assertEqual(response["Retry-After"], "300")
            self.assertNotIn("access", response.data)
            self.assertIsNone(authenticate(username="reader", password=self.password))
        with patch("accounts.backends.timezone.now", return_value=now + timedelta(seconds=299)):
            for password in (self.password, "wrong"):
                response = self.login(self.user.email, password)
                self.assertEqual(response.status_code, 429)
                self.assertEqual(response.data["retry_after"], 1)
        with patch("accounts.backends.timezone.now", return_value=now + timedelta(minutes=5)):
            self.assertEqual(self.login(password=self.password).status_code, 200)
        self.assertFalse(LoginFailure.objects.exists())

    def test_success_resets_failures_and_another_account_remains_available(self):
        for _ in range(4):
            self.assertEqual(self.login().status_code, 401)
        self.assertEqual(self.login(password=self.password).status_code, 200)
        for _ in range(4):
            self.assertEqual(self.login().status_code, 401)
        self.assertEqual(self.login().status_code, 429)
        get_user_model().objects.create_user("other", "other@example.org", self.password)
        self.assertEqual(self.login("other", self.password).status_code, 200)

    def test_wrong_password_after_expiry_starts_at_one(self):
        LoginFailure.objects.create(user=self.user, attempts=5, locked_until=timezone.now())
        self.assertEqual(self.login().status_code, 401)
        failure = LoginFailure.objects.get(user=self.user)
        self.assertEqual(failure.attempts, 1)
        self.assertIsNone(failure.locked_until)


@skipUnless(connection.vendor == "postgresql", "Requires row locking")
class ConcurrentLoginTests(APITransactionTestCase):
    def test_simultaneous_fourth_and_fifth_failures_are_both_counted(self):
        user = get_user_model().objects.create_user("reader", "reader@example.org", "DifferentPass87")
        LoginFailure.objects.create(user=user, attempts=3)
        barrier = Barrier(2)

        def login(identifier):
            try:
                barrier.wait(timeout=10)
                response = APIClient().post(reverse("auth-login"), {
                    "username": identifier, "password": "incorrect",
                }, format="json")
                return response.status_code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            codes = list(pool.map(login, [user.username, user.email]))
        self.assertCountEqual(codes, [401, 429])
        failure = LoginFailure.objects.get(user=user)
        self.assertEqual(failure.attempts, 5)
        self.assertGreater(failure.locked_until, timezone.now())
