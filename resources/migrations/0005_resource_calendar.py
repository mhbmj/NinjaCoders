from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("resources", "0004_alter_digitalresource_cover_image")]

    operations = [
        migrations.AddField(
            model_name="digitalresource",
            name="calendar_type",
            field=models.CharField(
                blank=True, null=True, max_length=10,
                choices=[("jalali", "Jalali"), ("gregorian", "Gregorian")],
            ),
        ),
    ]
