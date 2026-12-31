"""Persian search keys for metadata and PostgreSQL generated content."""

import unicodedata

from django.db.models import Func, TextField, Value
from django.db.models.functions import Cast, Lower


SUBSTITUTIONS = (
    ("ي", "ی"),
    ("ى", "ی"),
    ("ك", "ک"),
    ("\u200c", ""),
    (" ", ""),
    ("\t", ""),
    ("\r", ""),
    ("\n", ""),
    ("\u00a0", ""),
)

DIACRITICS = (
    "\u064b", "\u064c", "\u064d", "\u064e", "\u064f",
    "\u0650", "\u0651", "\u0652", "\u0653", "\u0654",
    "\u0655", "\u0656", "\u0657", "\u0658", "\u0670",
    "\u06d6", "\u06d7", "\u06d8", "\u06d9", "\u06da",
    "\u06db", "\u06dc", "\u06df", "\u06e0", "\u06e1",
    "\u06e2", "\u06e3", "\u06e4", "\u06e7", "\u06e8",
    "\u06ea", "\u06eb", "\u06ec", "\u06ed",
)


def normalize_term(value):
    """Normalize user input without changing stored metadata."""
    value = unicodedata.normalize("NFC", str(value)).lower()

    value = "".join(
        character
        for character in value
        if character not in DIACRITICS
    )

    for old, new in SUBSTITUTIONS:
        value = value.replace(old, new)

    return value


def normalized(field):
    """Build a database text expression with an explicit output type."""
    expr = Cast(field, output_field=TextField())
    expr = Lower(expr, output_field=TextField())

    # PostgreSQL translates characters and removes unmapped marks in one pass.
    return Func(
        expr,
        Value("".join(old for old, _ in SUBSTITUTIONS) + "".join(DIACRITICS)),
        Value("".join(new for _, new in SUBSTITUTIONS)),
        function="TRANSLATE",
        output_field=TextField(),
    )
