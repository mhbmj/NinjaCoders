from datetime import timedelta
from math import ceil

from asgiref.sync import sync_to_async
from django.contrib.auth.backends import ModelBackend
from django.db import transaction
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables

from .models import CustomUser, LoginFailure


class LoginBackend(ModelBackend):
    """Count password failures across workers and both API and admin logins."""

    max_attempts = 5
    lock_duration = timedelta(minutes=5)

    @sensitive_variables("password")
    @transaction.atomic
    def authenticate(self, request, username=None, password=None, **kwargs):
        if username is None or password is None:
            return None
        # The user row exists even on the first failure. Lock before checking
        # the password so concurrent login attempts cannot skip the limit.
        user = CustomUser.objects.select_for_update().filter(username=username).first()
        if user is None:
            # Match Django's password hashing cost for unknown users.
            CustomUser().set_password(password)
            return None

        failure = LoginFailure.objects.filter(user=user).first()
        now = timezone.now()
        if failure and failure.locked_until:
            if failure.locked_until > now:
                if request is not None:
                    request.login_retry_after = ceil((failure.locked_until - now).total_seconds())
                return None
            failure.attempts = 0
            failure.locked_until = None

        if user.check_password(password):
            if not self.user_can_authenticate(user):
                return None
            if failure:
                failure.delete()
            return user

        if self.user_can_authenticate(user) and user.account_status == CustomUser.AccountStatus.ACTIVE:
            failure = failure or LoginFailure(user=user)
            failure.attempts += 1
            if failure.attempts >= self.max_attempts:
                failure.locked_until = timezone.now() + self.lock_duration
                if request is not None:
                    request.login_retry_after = int(self.lock_duration.total_seconds())
            failure.save()
        return None

    async def aauthenticate(self, request, username=None, password=None, **kwargs):
        return await sync_to_async(self.authenticate)(request, username, password, **kwargs)
