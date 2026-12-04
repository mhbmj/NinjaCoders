from django.contrib import admin
from .models import Category, Author, Publisher, DigitalResource


admin.site.register(Category)
admin.site.register(Author)
admin.site.register(Publisher)
admin.site.register(DigitalResource)