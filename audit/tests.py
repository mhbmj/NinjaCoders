from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.db import DatabaseError, connection, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from access.models import CustomPermission
from resources.models import DigitalResource

from .models import AuditLog, record_action


class AuditTests(TestCase):
    def setUp(self):
        self.actor = get_user_model().objects.create_superuser(
            "manager", "manager@example.org", "test-password"
        )
        self.client.force_login(self.actor)

    @skipUnless(connection.vendor == "postgresql", "PostgreSQL audit trigger")
    def test_history_survives_bulk_update_and_delete(self):
        event = record_action(self.actor, "user.create", self.actor)
        rows = AuditLog.objects.filter(pk=event.pk)
        with self.assertRaises(DatabaseError), transaction.atomic():
            rows.update(result="changed")
        with self.assertRaises(DatabaseError), transaction.atomic():
            rows.delete()
        self.assertEqual(rows.get().result, "success")

    def test_permission_admin_grant_and_revoke(self):
        resource = DigitalResource.objects.create(created_by=self.actor)
        data = {
            "user": self.actor.pk, "resource": resource.pk, "permission_type": "preview",
            "start_date_0": timezone.localdate().isoformat(), "start_date_1": "00:00:00",
            "is_active": "on", "granted_by": self.actor.pk,
        }
        added = self.client.post(reverse("admin:access_custompermission_add"), data)
        self.assertEqual(added.status_code, 302)
        grant = CustomPermission.objects.get()
        del data["is_active"]
        changed = self.client.post(reverse("admin:access_custompermission_change", args=[grant.pk]), data)
        self.assertEqual(changed.status_code, 302)
        events = AuditLog.objects.filter(actor=self.actor, target_id=grant.pk).order_by("pk")
        self.assertEqual(list(events.values_list("action_type", flat=True)),
                         ["permission.grant", "permission.revoke"])
