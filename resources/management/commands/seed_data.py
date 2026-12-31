
import hashlib
import secrets

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction

from resources.models import (
    Author,
    Category,
    DigitalResource,
    Publisher,
)


User = get_user_model()


def create_sample_pdf(title):
    """Create a small, valid PDF containing the sample book title."""

    safe_title = title.encode("ascii", errors="replace").decode("ascii")
    content = (
        f"BT /F1 18 Tf 50 750 Td ({safe_title}) Tj ET"
    ).encode("ascii")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            b"<< /Type /Page /Parent 2 0 R "
            b"/MediaBox [0 0 595 842] "
            b"/Resources << /Font << /F1 4 0 R >> >> "
            b"/Contents 5 0 R >>"
        ),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        (
            b"<< /Length "
            + str(len(content)).encode("ascii")
            + b" >>\nstream\n"
            + content
            + b"\nendstream"
        ),
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]

    for index, obj in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{index} 0 obj\n".encode("ascii"))
        pdf.extend(obj)
        pdf.extend(b"\nendobj\n")

    xref_offset = len(pdf)

    pdf.extend(b"xref\n0 6\n")
    pdf.extend(b"0000000000 65535 f \n")

    for offset in offsets[1:]:
        pdf.extend(
            f"{offset:010d} 00000 n \n".encode("ascii")
        )

    pdf.extend(
        (
            "trailer\n"
            "<< /Size 6 /Root 1 0 R >>\n"
            "startxref\n"
            f"{xref_offset}\n"
            "%%EOF\n"
        ).encode("ascii")
    )

    return bytes(pdf)


class Command(BaseCommand):
    help = "Create initial sample users and digital resources."

    def add_arguments(self, parser):
        parser.add_argument(
            "--sprint2", action="store_true",
            help="Include a researcher, subscription plan and restricted books for the Sprint 2 demo.",
        )

    def create_user(self, username, email, role, is_admin=False):
        password = secrets.token_urlsafe(12)

        user, created = User.objects.get_or_create(
            username=username,
            defaults={
                "email": email,
                "role": role,
                "account_status": User.AccountStatus.ACTIVE,
                "is_staff": is_admin,
                "is_superuser": is_admin,
            },
        )

        if created:
            user.set_password(password)
            user.save()

            self.stdout.write(
                self.style.SUCCESS(
                    f"Created user: {username}"
                )
            )
            self.stdout.write(
                f"  Email: {email}\n  Password: {password}"
            )
        else:
            self.stdout.write(
                self.style.WARNING(
                    f"User already exists: {username}. "
                    "Existing account information was left unchanged."
                )
            )

        return user

    @transaction.atomic
    def handle(self, *args, **options):

        self.stdout.write("Creating sample users...")

        admin = self.create_user(
            username="seed_admin",
            email="seed_admin@example.com",
            role=User.Role.ADMIN,
            is_admin=True,
        )

        librarian1 = self.create_user(
            username="seed_librarian1",
            email="seed_librarian1@example.com",
            role=User.Role.LIBRARIAN,
        )

        librarian2 = self.create_user(
            username="seed_librarian2",
            email="seed_librarian2@example.com",
            role=User.Role.LIBRARIAN,
        )

        member1 = self.create_user(
            username="seed_member1",
            email="seed_member1@example.com",
            role=User.Role.MEMBER,
        )

        member2 = self.create_user(
            username="seed_member2",
            email="seed_member2@example.com",
            role=User.Role.MEMBER,
        )

        self.stdout.write(
            self.style.SUCCESS("Sample users created.")
        )

        self.stdout.write("\nCreating sample categories...")

        sample_books = [
            {
                "title": "Sample Book 1",
                "category": "ادبیات",
                "slug": "sample-literature",
                "author": "نویسنده نمونه ۱",
                "year": 2020,
            },
            {
                "title": "Sample Book 2",
                "category": "فلسفه",
                "slug": "sample-philosophy",
                "author": "نویسنده نمونه ۲",
                "year": 2021,
            },
            {
                "title": "Sample Book 3",
                "category": "تاریخ",
                "slug": "sample-history",
                "author": "نویسنده نمونه ۳",
                "year": 2022,
            },
            {
                "title": "Sample Book 4",
                "category": "علوم",
                "slug": "sample-science",
                "author": "نویسنده نمونه ۴",
                "year": 2023,
            },
            {
                "title": "Sample Book 5",
                "category": "داستان",
                "slug": "sample-fiction",
                "author": "نویسنده نمونه ۵",
                "year": 2024,
            },
        ]

        if options["sprint2"]:
            from subscriptions.models import SubscriptionPlan

            self.create_user(
                username="seed_researcher",
                email="seed_researcher@example.com",
                role=User.Role.RESEARCHER,
            )
            SubscriptionPlan.objects.get_or_create(
                title="Sprint 2 - 30 days", duration_days=30, price=100000,
                download_limit=10, is_active=True,
            )
            for policy in (DigitalResource.AccessPolicy.MEMBERS, DigitalResource.AccessPolicy.CONFIDENTIAL):
                sample_books.append({
                    **sample_books[0],
                    "title": f"Sprint 2 - {policy.value}",
                    "policy": policy,
                })

        publisher, _ = Publisher.objects.get_or_create(
            name="ناشر نمونه"
        )

        for book in sample_books:
            category, _ = Category.objects.get_or_create(
                slug=book["slug"],
                defaults={
                    "name": book["category"],
                    "description": (
                        "دسته‌بندی نمونه برای داده‌های اولیه"
                    ),
                },
            )

            author, _ = Author.objects.get_or_create(
                name=book["author"],
                defaults={
                    "biography": (
                        "نویسنده نمونه برای آزمایش پروژه"
                    ),
                },
            )

            pdf_content = create_sample_pdf(book["title"])
            file_hash = hashlib.sha256(pdf_content).hexdigest()

            resource, created = DigitalResource.objects.get_or_create(
                file_hash=file_hash,
                defaults={
                    "title": book["title"],
                    "publisher": publisher,
                    "category": category,
                    "publication_year": book["year"],
                    "calendar_type": "gregorian",
                    "language": "fa",
                    "file_type": DigitalResource.FileType.PDF,
                    "file_size": len(pdf_content),
                    "status": DigitalResource.Status.PUBLISHED,
                    "access_policy": book.get("policy", DigitalResource.AccessPolicy.PUBLIC),
                    "created_by": librarian1,
                },
            )

            if created:
                resource.file_path.save(
                    f"{book['slug']}.pdf",
                    ContentFile(pdf_content),
                    save=True,
                )

                self.stdout.write(
                    self.style.SUCCESS(
                        f"Created resource: {book['title']}"
                    )
                )
            else:
                # Restore the file if its database record exists
                # but the physical file is missing.
                if (
                    not resource.file_path
                    or not resource.file_path.storage.exists(
                        resource.file_path.name
                    )
                ):
                    resource.file_path.save(
                        f"{book['slug']}.pdf",
                        ContentFile(pdf_content),
                        save=True,
                    )

                self.stdout.write(
                    f"Resource already exists: {book['title']}"
                )

            resource.authors.add(author)

        self.stdout.write(
            self.style.SUCCESS(
                "\nSeed data completed successfully!"
            )
        )

        self.stdout.write(
            "\nCreated or verified:"
            "\n- 1 Admin"
            "\n- 2 Librarians"
            "\n- 2 Members"
            f"\n- {len(sample_books)} Sample books"
        )
        if options["sprint2"]:
            self.stdout.write("- 1 Researcher\n- 1 Subscription plan")
