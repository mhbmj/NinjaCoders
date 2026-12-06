
from io import StringIO

from django.contrib.auth import get_user_model
from django.test import TestCase

from resources.management.commands.seed_data import Command


User = get_user_model()


class SeedDataUserTests(TestCase):

    def test_existing_user_account_information_is_not_modified(self):
        user = User.objects.create(
            username="existing_seed_user",
            email="original@example.com",
            role=User.Role.MEMBER,
            account_status=User.AccountStatus.INACTIVE,
            is_staff=True,
            is_superuser=True,
        )

        original_values = {
            "role": user.role,
            "account_status": user.account_status,
            "is_staff": user.is_staff,
            "is_superuser": user.is_superuser,
            "email": user.email,
        }

        command = Command(stdout=StringIO())

        command.create_user(
            username="existing_seed_user",
            email="new@example.com",
            role=User.Role.ADMIN,
            is_admin=False,
        )

        user.refresh_from_db()

        self.assertEqual(user.role, original_values["role"])
        self.assertEqual(
            user.account_status,
            original_values["account_status"],
        )
        self.assertEqual(user.is_staff, original_values["is_staff"])
        self.assertEqual(
            user.is_superuser,
            original_values["is_superuser"],
        )
        self.assertEqual(user.email, original_values["email"])
