from datetime import timedelta

from django.contrib.auth.models import AnonymousUser, Group
from django.utils import timezone

from resources.models import Collection, DigitalResource

from .services import (
    DOWNLOAD,
    ONLINE_READ,
    OPERATIONS,
    PREVIEW,
    VIEW_METADATA,
    accessible_resources,
    can_access,
)
from .test_custom_permissions import PermissionTestBase, give_subscription, make_user


def ids(user, operation, queryset=None):
    if queryset is None:
        queryset = DigitalResource.objects.all()
    return set(accessible_resources(user, queryset, operation).values_list("pk", flat=True))


class AccessibleResourcesTests(PermissionTestBase):
    def setUp(self):
        super().setUp()
        self.resources = {}
        for policy in ("public", "members", "confidential", "weird"):
            for status in ("published", "draft", "archived"):
                self.resources[(policy, status)] = self.make_resource(policy, status)

        confidential = self.resources[("confidential", "published")]
        members = self.resources[("members", "published")]

        guest = AnonymousUser()
        plain = make_user("plain")

        subscribed = make_user("subscribed")
        collection = Collection.objects.create(title="covered", created_by=subscribed)
        collection.resources.add(members)
        give_subscription(subscribed).plan.collections.add(collection)

        expired = make_user("expired")
        give_subscription(expired, status="active", start_days=-60, end_days=-1).plan.collections.add(collection)

        permitted = make_user("permitted")
        self.grant(confidential, DOWNLOAD, user=permitted)
        self.grant(members, ONLINE_READ, user=permitted)
        self.grant(self.resources[("confidential", "draft")], VIEW_METADATA, user=permitted)
        self.grant(
            confidential,
            PREVIEW,
            user=permitted,
            end_date=timezone.now() + timedelta(days=1),
        )

        grouped = make_user("grouped")
        group = Group.objects.create(name="group-one")
        grouped.groups.add(group)
        self.grant(confidential, ONLINE_READ, group=group)

        researcher = make_user("rita", role="RESEARCHER")
        self.grant(confidential, VIEW_METADATA, user=researcher)

        revoked = make_user("revoked")
        permission = self.grant(confidential, DOWNLOAD, user=revoked)
        permission.is_active = False
        permission.save()

        blocked = make_user("blocked", account_status="blocked")
        self.grant(confidential, DOWNLOAD, user=blocked)

        inactive = make_user("sleepy", account_status="inactive")
        admin = make_user("boss", role="ADMIN")

        manager_permitted = make_user("mgr_permitted", role="LIBRARIAN")
        self.grant(confidential, DOWNLOAD, user=manager_permitted)

        self.users = {
            "guest": guest,
            "plain": plain,
            "subscribed": subscribed,
            "expired": expired,
            "permitted": permitted,
            "grouped": grouped,
            "researcher": researcher,
            "revoked": revoked,
            "blocked": blocked,
            "inactive": inactive,
            "librarian": self.librarian,
            "admin": admin,
            "manager_permitted": manager_permitted,
        }

    def test_matches_can_access_for_every_user_and_operation(self):
        everything = list(DigitalResource.objects.all())
        self.assertEqual(len(everything), 12)
        for name, user in self.users.items():
            for operation in OPERATIONS:
                with self.subTest(user=name, operation=operation):
                    expected = {r.pk for r in everything if can_access(user, r, operation)}
                    self.assertEqual(ids(user, operation), expected)

    def test_known_examples_so_the_comparison_is_not_empty(self):
        public = self.resources[("public", "published")].pk
        members = self.resources[("members", "published")].pk
        confidential = self.resources[("confidential", "published")].pk
        hidden_confidential = self.resources[("confidential", "draft")].pk

        self.assertEqual(ids(self.users["guest"], PREVIEW), {public})
        self.assertEqual(ids(self.users["guest"], DOWNLOAD), set())
        self.assertEqual(ids(self.users["blocked"], VIEW_METADATA), set())
        self.assertIn(members, ids(self.users["subscribed"], DOWNLOAD))
        self.assertNotIn(members, ids(self.users["expired"], DOWNLOAD))
        self.assertIn(confidential, ids(self.users["permitted"], DOWNLOAD))
        self.assertNotIn(confidential, ids(self.users["plain"], VIEW_METADATA))
        self.assertNotIn(hidden_confidential, ids(self.users["permitted"], VIEW_METADATA))
        self.assertNotIn(confidential, ids(self.users["revoked"], DOWNLOAD))
        self.assertIn(confidential, ids(self.users["grouped"], ONLINE_READ))

    def test_managers_see_all_resources_but_need_permission_for_confidential_files(self):
        confidential_pks = {
            self.resources[("confidential", status)].pk
            for status in ("published", "draft", "archived")
        }
        published_confidential = self.resources[("confidential", "published")].pk

        for name in ("librarian", "admin"):
            manager = self.users[name]
            self.assertEqual(len(ids(manager, VIEW_METADATA)), 12)
            self.assertEqual(len(ids(manager, PREVIEW)), 12)
            for operation in (ONLINE_READ, DOWNLOAD):
                visible = ids(manager, operation)
                self.assertEqual(len(visible), 9)
                self.assertTrue(visible.isdisjoint(confidential_pks))

        manager = self.users["manager_permitted"]
        self.assertIn(published_confidential, ids(manager, DOWNLOAD))
        self.assertEqual(len(ids(manager, DOWNLOAD)), 10)
        self.assertNotIn(published_confidential, ids(manager, ONLINE_READ))

    def test_result_can_be_filtered_and_counted_further(self):
        queryset = DigitalResource.objects.filter(language="en")
        result = accessible_resources(self.users["plain"], queryset, VIEW_METADATA)
        published_visible = {
            self.resources[("public", "published")].pk,
            self.resources[("members", "published")].pk,
        }
        self.assertEqual(result.count(), 2)
        self.assertEqual(set(result.values_list("pk", flat=True)), published_visible)

    def test_unknown_operation_raises_error(self):
        with self.assertRaises(ValueError):
            accessible_resources(self.users["plain"], DigitalResource.objects.all(), "delete")
