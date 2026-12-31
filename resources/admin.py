from django.contrib import admin
from django.db.models import Q

from .models import Author, Category, DigitalResource, Publisher, ResourceAuthor, ResourceTranslator


@admin.register(Author)
class AuthorAdmin(admin.ModelAdmin):
    list_display = ("name", "is_author", "is_translator")
    list_filter = ("is_author", "is_translator")
    search_fields = ("name",)


class CreditInline(admin.TabularInline):
    extra = 0

    def get_formset(self, request, obj=None, **kwargs):
        # Keep historical credits editable after a person's roles change.
        permitted = Q(**{self.role: True})
        if obj:
            permitted |= Q(pk__in=self.model.objects.filter(resource=obj).values("author_id"))
        formset = super().get_formset(request, obj, **kwargs)
        formset.form.base_fields["author"].queryset = Author.objects.filter(permitted).order_by("name", "pk")
        return formset


class AuthorInline(CreditInline):
    model = ResourceAuthor
    role = "is_author"
    verbose_name_plural = "نویسندگان"


class TranslatorInline(CreditInline):
    model = ResourceTranslator
    role = "is_translator"
    verbose_name_plural = "مترجمان"


@admin.register(DigitalResource)
class ResourceAdmin(admin.ModelAdmin):
    inlines = [AuthorInline, TranslatorInline]

    def has_delete_permission(self, request, obj=None):
        # Permanent deletion requires the audited API and file cleanup.
        return False


admin.site.register(Category)
admin.site.register(Publisher)
