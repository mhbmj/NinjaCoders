from django.contrib.auth.models import AnonymousUser
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from access.services import PREVIEW, VIEW_METADATA, accessible_resources, can_access
from access.tests import make_user
from .models import Author, Category, Collection, DigitalResource, Publisher, Tag


class OrganizationTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.manager = make_user("catalog_admin", "LIBRARIAN")
        cls.member = make_user("catalog_reader")
        cls.book = DigitalResource.objects.create(
            created_by=cls.manager, title="داستان", status="published", access_policy="public",
            category=Category.objects.create(name="ادبیات", slug="fiction"),
            publisher=Publisher.objects.create(name="ناشر"),
        )
        cls.path = f"/api/resources/{cls.book.pk}/"
        cls.tag = Tag.objects.create(title="كتاب‌های من", slug="کتاب")
        cls.group = Collection.objects.create(title="داستان", created_by=cls.manager)
        cls.secret = Collection.objects.create(title="خاص", is_confidential=True, created_by=cls.manager)

    def test_management_and_visibility(self):
        for endpoint in ("tags", "collections"):
            path = f"/api/{endpoint}/"
            data = {"title": "تاریخ", "resource_ids": [self.book.pk, self.book.pk]}
            if endpoint == "tags":
                data["slug"] = "تاریخ"
            self.client.force_authenticate(self.member)
            self.assertEqual(self.client.post(path, data, format="json").status_code, 403)
            self.client.force_authenticate(self.manager)
            result = self.client.post(path, data, format="json")
            self.assertEqual(result.status_code, 201, result.data)
            self.assertEqual(result.data["resource_ids"], [self.book.pk])
            detail = path + str(result.data["id"]) + "/"
            self.client.force_authenticate(None)
            self.assertNotIn("resource_ids", self.client.get(detail).data)
            self.client.force_authenticate(self.manager)
            self.assertEqual(self.client.patch(detail, {"resource_ids": []}, format="json").data["resource_ids"], [])
            self.assertEqual(self.client.delete(detail).status_code, 204)
        self.book.refresh_from_db()
        self.assertEqual(self.book.version, 5)

    def test_confidential_group_not_exposed_even_on_explicit_public_book(self):
        self.book.collections.add(self.secret)
        self.assertEqual(self.client.get(self.path).data["collections"], [])
        self.assertEqual(self.client.get(f"/api/collections/{self.secret.pk}/").status_code, 404)
        self.assertEqual(self.client.get("/api/resources/", {"collection": self.secret.pk}).data["count"], 0)

    def test_catalog_multiple_filters_normalized_keywords_and_no_duplicates(self):
        self.book.tags.add(self.tag, Tag.objects.create(title="کتاب دوم", slug="second"))
        self.book.collections.add(self.group)
        self.book.translators.add(Author.objects.create(name="مينا", is_translator=True))
        query = {"tag": [self.tag.pk, 999], "collection": [self.group.pk, 999], "search": "کتاب"}
        response = self.client.get("/api/resources/", query)
        self.assertEqual(response.data["count"], 1)
        for term in ("مینا", "second", "كتاب هاي من"):
            self.assertEqual(self.client.get("/api/resources/", {**query, "search": term}).data["count"], 1)
        self.assertEqual(self.client.get("/api/resources/", {**query, "collection": 999}).data["count"], 0)
        data = self.client.get(self.path).data
        self.assertEqual(data["category_name"], "ادبیات")
        self.assertEqual(data["publisher_name"], "ناشر")
        self.assertEqual(data["publisher"], self.book.publisher_id)
        self.book.status = "archived"
        self.book.save()
        self.assertEqual(self.client.get("/api/resources/", query).data["count"], 0)

    def test_inheritance_matches_list_detail_and_preview(self):
        self.book.access_policy = "inherit"
        self.book.save()
        self.book.collections.add(self.group)
        for confidential in (False, True):
            if confidential:
                self.book.collections.add(self.secret)
            for user, expected in [(AnonymousUser(), False), (self.member, not confidential), (self.manager, True)]:
                for op in (VIEW_METADATA, PREVIEW):
                    self.assertEqual(can_access(user, self.book, op), expected)
                    self.assertEqual(accessible_resources(user, DigitalResource.objects.all(), op).exists(), expected)
        self.client.force_authenticate(self.manager)
        self.assertEqual(self.client.get("/api/resources/", {"access_policy": "confidential"}).data["count"], 1)

    def test_resource_form_and_last_collection_guards(self):
        self.client.force_authenticate(self.manager)
        data = {"access_policy": "inherit", "version": 1}
        self.assertEqual(self.client.patch(self.path, data, format="json").status_code, 400)
        data.update(tags=[self.tag.pk], collections=[self.group.pk])
        response = self.client.patch(self.path, data, format="multipart")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["tags"], [self.tag.pk])
        path = f"/api/collections/{self.group.pk}/"
        self.assertEqual(self.client.delete(path).status_code, 400)
        self.assertEqual(self.client.patch(path, {"resource_ids": []}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(self.path, {"collections": [], "version": 2}, format="json").status_code, 400)
        response = self.client.patch(self.path, {"tags": "", "version": 2}, format="multipart")
        self.assertEqual(response.data["tags"], [])
        self.assertEqual(response.data["collections"], [self.group.pk])

    @override_settings(FILE_UPLOAD_MAX_MEMORY_SIZE=1)
    def test_disk_backed_upload_reaches_validation(self):
        self.client.force_authenticate(self.manager)
        result = self.client.post("/api/resources/", {
            "file_path": SimpleUploadedFile("invalid.pdf", b"invalid"),
            "tags": [self.tag.pk],
        }, format="multipart")
        self.assertEqual(result.status_code, 400)
        self.assertEqual(DigitalResource.objects.count(), 1)

    def test_draft_may_wait_for_a_collection_but_cannot_publish(self):
        self.client.force_authenticate(self.manager)
        draft = self.client.post("/api/resources/drafts/", {"access_policy": "inherit", "tags": [self.tag.pk]}, format="json")
        self.assertEqual(draft.status_code, 201, draft.data)
        self.assertEqual(draft.data["tags"], [self.tag.pk])
        result = self.client.post("/api/resources/%s/publish/" % draft.data["id"], {"version": 1})
        self.assertEqual(result.status_code, 400)
        self.assertIn("collections", result.data["errors"])
