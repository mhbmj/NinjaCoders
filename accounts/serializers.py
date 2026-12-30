import re
from base64 import b64encode
from io import BytesIO

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password
from django.contrib.auth.password_validation import (
    validate_password as django_validate_password,
)
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from PIL import Image, ImageOps
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenRefreshSerializer

from .authentication import SessionRefreshToken
from .models import ProfileAvatar

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    avatar = serializers.SerializerMethodField()

    def get_avatar(self, user):
        image = ProfileAvatar.objects.filter(user_id=user.pk).values_list("jpeg", flat=True).first()
        return "data:image/jpeg;base64," + b64encode(image).decode("ascii") if image else None

    class Meta:
        model = User
        fields = ("id", "username", "email", "first_name", "last_name",
                  "role", "phone_number", "account_status", "date_joined", "avatar")
        read_only_fields = fields


class ProfileUpdateSerializer(serializers.ModelSerializer):
    avatar = serializers.FileField(required=False, allow_null=True, write_only=True)

    class Meta:
        model = User
        fields = ("first_name", "last_name", "phone_number", "avatar")

    def validate_avatar(self, upload):
        if upload is None:
            return None
        if upload.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("حجم عکس نباید بیشتر از ۵ مگابایت باشد.")
        try:
            with Image.open(upload, formats=("JPEG", "PNG", "WEBP")) as source:
                if source.width * source.height > 16_000_000:
                    raise serializers.ValidationError("عکس باید حداکثر ۱۶ مگاپیکسل باشد.")
                if getattr(source, "is_animated", False):
                    raise serializers.ValidationError("لطفاً یک عکس ثابت انتخاب کنید.")
                # Apply camera rotation before cropping. Re-encode on a clean canvas
                # to discard EXIF/GPS, transparent pixels and the original file.
                ImageOps.exif_transpose(source, in_place=True)
                crop = ImageOps.fit(source.convert("RGBA"), (320, 320), method=Image.Resampling.LANCZOS)
                thumbnail = Image.new("RGB", crop.size, "white")
                thumbnail.paste(crop, mask=crop.getchannel("A"))
                output = BytesIO()
                thumbnail.save(output, "JPEG", quality=86, optimize=True)
                return output.getvalue()
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
            raise serializers.ValidationError("یک عکس سالم با فرمت JPG، PNG یا WebP انتخاب کنید.") from exc

    def validate(self, attrs):
        unknown = set(self.initial_data) - set(self.fields)
        if unknown:
            raise serializers.ValidationError({key: "این فیلد قابل ویرایش نیست." for key in unknown})
        if not attrs:
            raise serializers.ValidationError("حداقل یک فیلد برای ویرایش بفرستید.")
        return attrs

    def validate_phone_number(self, value):
        if not value:
            return ""
        digits = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
        number = value.translate(digits)
        if not re.fullmatch(r"09[0-9]{9}", number):
            raise serializers.ValidationError("شماره موبایل باید با ۰۹ شروع شود و ۱۱ رقم باشد.")
        return number

    @transaction.atomic
    def update(self, instance, validated_data):
        if "avatar" in validated_data:
            jpeg = validated_data.pop("avatar")
            if jpeg is None:
                ProfileAvatar.objects.filter(user_id=instance.pk).delete()
            else:
                ProfileAvatar.objects.update_or_create(user_id=instance.pk, defaults={"jpeg": jpeg})
        # Preserve role and account changes made concurrently by an administrator.
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if validated_data:
            instance.save(update_fields=validated_data.keys())
        return instance


def validate_new_password(password, user, field):
    if password != password.strip():
        raise serializers.ValidationError({field: "ابتدا و انتهای رمز نباید فاصله باشد."})
    if not any(c.isalpha() for c in password) or not any(c.isdecimal() for c in password):
        raise serializers.ValidationError({field: "رمز باید شامل حرف و عدد باشد."})
    try:
        django_validate_password(password, user=user)
    except DjangoValidationError as exc:
        messages = {
            "password_too_short": "رمز باید حداقل ۸ نویسه داشته باشد.",
            "password_too_common": "این رمز رایج است. رمز دیگری انتخاب کنید.",
            "password_too_similar": "رمز به اطلاعات حساب شما خیلی شبیه است.",
        }
        raise serializers.ValidationError({
            field: [messages.get(e.code, "رمز قوی‌تری انتخاب کنید.") for e in exc.error_list]
        }) from exc


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True, trim_whitespace=False, max_length=128,
        error_messages={"max_length": "رمز باید حداکثر ۱۲۸ نویسه داشته باشد."},
    )

    class Meta:
        model = User
        fields = ("username", "email", "password", "first_name",
                  "last_name", "phone_number")

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("این ایمیل قبلاً ثبت شده است.")
        return value

    def validate(self, attrs):
        candidate = User(**{key: value for key, value in attrs.items() if key != "password"})
        validate_new_password(attrs["password"], candidate, "password")
        return attrs

    def create(self, validated_data):
        # نقش در فیلدها نیست، پس همیشه MEMBER می‌شود
        return User.objects.create_user(**validated_data)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate(self, attrs):
        current = attrs["current_password"]
        password = attrs["new_password"]
        if not check_password(current, self.instance.password):
            raise serializers.ValidationError({"current_password": "رمز عبور فعلی درست نیست."})
        if password != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "تکرار رمز با رمز جدید یکسان نیست."})
        if password == current:
            raise serializers.ValidationError({"new_password": "رمز جدید باید با رمز فعلی متفاوت باشد."})
        validate_new_password(password, self.instance, "new_password")
        return attrs


class SessionRefreshSerializer(TokenRefreshSerializer):
    token_class = SessionRefreshToken


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["username"] = user.username
        token["role"] = user.role
        token["session_version"] = user.session_version
        return token

    def validate(self, attrs):
        field = self.username_field
        identifier = attrs[field].strip()
        attrs[field] = identifier

        if not User.objects.filter(username=identifier).exists():
            matches = list(
                User.objects.filter(
                    Q(username__iexact=identifier) | Q(email__iexact=identifier)
                ).values_list("username", flat=True)[:2]
            )
            if len(matches) == 1:
                attrs[field] = matches[0]

        data = super().validate(attrs)
        if self.user.account_status != "active":
            raise PermissionDenied("حساب کاربری فعال نیست.")
        data["user"] = UserSerializer(self.user).data
        return data
