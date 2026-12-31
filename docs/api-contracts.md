# قرارداد API کتابخانهٔ دیجیتال

این راهنما مسیرهای فعال Django REST Framework را برای توسعهٔ فرانت‌اند و آزمون API جمع‌بندی می‌کند. مبنای آن [مسیرهای پروژه](../config/urls.py) و قراردادهای هر ماژول است. برای راه‌اندازی محلی به [README](../README.md) مراجعه کنید.

[حساب و ورود](#auth) · [کاتالوگ](#catalog) · [مدیریت منابع](#resources) · [مطالعه و دانلود](#files) · [اشتراک و مجوز](#admin) · [گزارش‌ها](#reports) · [خطاها](#errors) · [اسناد تکمیلی](#references)

## شیوهٔ ارسال درخواست

- نشانی محلی سرور `http://localhost:8000` است. مسیرهای جدول‌ها کامل‌اند. اگر `baseURL` به `/api` ختم می‌شود، پیشوند `/api` را دوباره اضافه نکنید. اسلش پایانی را حفظ کنید.
- `{pk}` را با شناسهٔ عددی شیء مربوط جایگزین کنید. ورودی‌های `GET` در رشتهٔ پرس‌وجو هستند. برای بقیهٔ درخواست‌ها از `application/json` و برای ارسال فایل از `multipart/form-data` استفاده کنید.
- برای عملیات نیازمند ورود، هدر `Authorization: Bearer <access>` را ارسال کنید. برای درخواست مهمان این هدر را حذف کنید.
- «مدیریت منابع» برای حساب فعال `ADMIN`، `LIBRARIAN` یا ابرکاربر است. مسیرهای `/api/admin/` نقش `ADMIN` می‌خواهند. مشاهدهٔ مشخصات کتاب به‌تنهایی مجوز مطالعه یا دانلود نمی‌دهد.
- در جدول‌ها، فیلدهای اصلی پاسخ ذکر شده‌اند. مثال‌هایی که با «بخشی از پاسخ» مشخص شده‌اند، فیلدهای دیگر را برای خوانایی حذف می‌کنند. شناسه‌ها و توکن‌ها نمونه‌اند.

<a id="auth"></a>

## حساب، ورود و کتابخانهٔ شخصی

| روش و مسیر | ورودی | پاسخ موفق |
|---|---|---|
| `POST /api/auth/register/` | `username`، `email`، `password` و در صورت نیاز `first_name`، `last_name`، `phone_number` | `201` مشخصات عضو جدید، بدون توکن |
| `POST /api/auth/login/` | `username` برای نام کاربری یا ایمیل و `password` | `200` شامل `access`، `refresh` و `user` |
| `POST /api/auth/token/refresh/` | `refresh` | `200` با `access` جدید |
| `POST /api/auth/logout/` | توکن دسترسی در هدر و `refresh` همان حساب در بدنه | `200` با `detail` و ابطال توکن تمدید |
| `GET /api/auth/me/` | حساب واردشده | `200` مشخصات حساب |
| `PATCH /api/auth/me/` | یک یا چند فیلد از `first_name`، `last_name`، `phone_number` و `avatar` | `200` مشخصات به‌روز |
| `POST /api/auth/me/password/` | `current_password`، `new_password`، `confirm_password` | `200` جفت توکن جدید، نشست‌های قبلی نامعتبر می‌شوند |
| `GET /api/auth/me/library/` | `page`، `search`، `access` با مقدار `all`، `online_read` یا `download` | `200` شامل `counts`، `subscription`، `matched`، `page`، `pages`، `results` و `server_time`، هر صفحه ۶ منبع |
| `GET /api/auth/me/favorites/` | `page` و `search` | `200` شامل `count`، `page`، `pages` و `results`، هر صفحه ۹ منبع |
| `PUT /api/auth/me/favorites/{pk}/` | شناسهٔ منبع قابل مشاهده، بدون بدنه | `200` با `is_favorite=true` |
| `DELETE /api/auth/me/favorites/{pk}/` | شناسهٔ منبع | `204` بدون بدنه |

رمز ثبت‌نام و رمز جدید باید ۸ تا ۱۲۸ نویسه، حداقل یک حرف و یک رقم داشته باشند. فاصله در ابتدا و انتها پذیرفته نمی‌شود. اعتبارسنجی‌های رمز Django نیز اجرا می‌شوند. برای تغییر رمز، دو مقدار جدید باید برابر و با رمز قبلی متفاوت باشند. برای عکس پروفایل، فایل JPEG، PNG یا WebP تا ۵ مگابایت بفرستید. برای حذف عکس از `{"avatar":null}` استفاده کنید.

### نمونهٔ ورود با ایمیل

درخواست `POST /api/auth/login/` با بدنهٔ زیر ارسال می‌شود.

```json
{"username":"reader@example.com","password":"DemoBook482!"}
```

بخشی از پاسخ `200` را می‌بینید.

```json
{
  "access": "<access>",
  "refresh": "<refresh>",
  "user": {"id": 7, "username": "reader", "role": "MEMBER", "account_status": "active"}
}
```

طبق [تنظیمات فعلی](../config/settings.py)، عمر توکن دسترسی ۶۰ دقیقه و توکن تمدید ۷ روز است. در صورت انقضای توکن دسترسی، `{"refresh":"<refresh>"}` را به مسیر تمدید بفرستید و درخواست اصلی را با `access` جدید تکرار کنید.

**محدودیت ورود** از پنجمین رمز اشتباه متوالی برای همان حساب شروع می‌شود. در این ۵ دقیقه رمز صحیح هم پذیرفته نمی‌شود. تلاش دوباره، زمان قفل را بیشتر نمی‌کند. برای شمارش معکوس از هدر `Retry-After` یا `retry_after` برحسب ثانیه استفاده کنید. نمونهٔ پاسخ `429` در شروع قفل را می‌بینید.

```json
{
  "code": "login_locked",
  "detail": "به دلیل پنج تلاش ناموفق، ورود به این حساب موقتاً بسته شده است.",
  "retry_after": 300
}
```

<a id="catalog"></a>

## کاتالوگ و داده‌های مرجع

| روش و مسیر | ورودی | پاسخ موفق |
|---|---|---|
| `GET /api/resources/` | فیلترهای زیر | `200` صفحه‌ای از منابع قابل مشاهده |
| `GET /api/resources/{pk}/` | شناسهٔ منبع | `200` مشخصات منبع و تصمیم‌های `access.online_read` و `access.download` شامل `allowed` و `reason` |
| `GET /api/categories/` | بدون پارامتر الزامی | `200` آرایهٔ دسته‌ها با `id`، `name` و `title` |
| `GET /api/authors/` | `is_author` و `is_translator` با مقدار `true` یا `false` | `200` آرایهٔ افراد با `id` و `name` |
| `GET /api/publishers/` | بدون پارامتر الزامی | `200` آرایهٔ ناشران با `id` و `name` |
| `POST /api/resources/{pk}/views/` | هدر `Idempotency-Key` به شکل UUID، بدنهٔ خالی یا `{}` | `204` ثبت بازدید منبع منتشرشده، تکرار همان کلید برای همان بازدید رویداد جدید نمی‌سازد |

### فیلترها و صفحه‌بندی

- `search` حداکثر ۲۵۵ نویسه است. عنوان، ناشر، ISBN، نام نویسنده یا مترجم و عنوان یا نامک برچسب را جست‌وجو می‌کند.
- `category`، `tag`، `collection`، `language`، `file_type` و `access_policy` تکرارپذیرند. مقادیر یک کلید با «یا» و فیلترهای متفاوت با «و» ترکیب می‌شوند. دسته شامل زیردسته‌ها هم هست. فیلتر دسترسی بر اساس سیاست مؤثر اعمال می‌شود.
- `status` یکی از `draft`، `published` یا `archived` است. فیلترها دامنهٔ دسترسی کاربر را گسترش نمی‌دهند.
- همراه `year_from` یا `year_to`، مقدار `calendar_type` را به شکل `jalali` یا `gregorian` بفرستید. هر دو مرز در بازه‌اند. سال بین ۱۰۰۰ تا ۹۹۹۹ است.
- `sort` یکی از `relevance`، `title`، `publication_date` یا `created_at` است. `page` از ۱ شروع می‌شود. `page_size` به‌طور پیش‌فرض ۱۰ و حداکثر ۵۰ است.

نمونهٔ جست‌وجوی دو نوع فایل با فیلتر سال شمسی

```http
GET /api/resources/?language=fa&file_type=pdf&file_type=epub&calendar_type=jalali&year_from=1402&sort=title&page=1 HTTP/1.1
Host: localhost:8000
```

بخشی از پاسخ `200` برای یک نتیجه

```json
{
  "count": 1,
  "next": null,
  "previous": null,
  "results": [
    {"id": 42, "title": "طراحی نرم‌افزار", "language": "fa", "file_type": "pdf", "version": 3}
  ]
}
```

<a id="resources"></a>

## مدیریت منابع

| روش و مسیر | ورودی | پاسخ موفق |
|---|---|---|
| `POST /api/resources/drafts/` | اطلاعات ناقص یا `{}` | `201` منبع با وضعیت `draft` |
| `POST /api/resources/` | فیلدهای منبع، `status` پیش‌فرض `draft` یا برای انتشار مستقیم `published` | `201` منبع ثبت‌شده |
| `PATCH /api/resources/{pk}/` | فیلدهای تغییرکرده و `version` | `200` منبع با نسخهٔ جدید |
| `PUT /api/resources/{pk}/` | اطلاعات منبع و `version` | `200` منبع با نسخهٔ جدید |
| `POST /api/resources/{pk}/publish/` | نسخهٔ فعلی پیش‌نویس، مانند `{"version":2}` | `200` منبع منتشرشده |
| `DELETE /api/resources/{pk}/` | نسخهٔ فعلی در بدنه، مانند `{"version":3}` | `200` شامل `message` و `version`، بایگانی با حفظ فایل |
| `DELETE /api/resources/{pk}/permanent/` | فقط `ADMIN`، بدنهٔ JSON مانند `{"version":3,"confirm":true}` | `204` پس از حذف دائمی، بدون بدنه |

### حذف دائمی و حفظ سابقه

در مدیریت منابع، مدیر پیش از تأیید نام و شناسهٔ هدف و اثر حذف را می‌بیند. حذف دائمی رکورد منبع، مجوزهای مختص آن، علاقه‌مندی‌ها و ارتباط‌های آن را حذف می‌کند. رویداد `resource.deleted` با شناسهٔ هدف در ممیزی باقی می‌ماند. فایل اصلی و جلد پس از ثبت قطعی تراکنش حذف می‌شوند، مگر اینکه منبع دیگری از همان مسیر استفاده کند.

- تأیید صریح الزامی است. نبود آن با `400 confirmation_required` و نسخهٔ قدیمی با `409 version_conflict` پاسخ داده می‌شود.
- وجود سابقهٔ استفادهٔ حفاظت‌شده باعث `409 resource_protected` می‌شود. در این حالت بایگانی همچنان ممکن است.
- اگر حذف رکورد موفق باشد اما پاک‌سازی فایل خطا بدهد، پاسخ `200` با کد `cleanup_failed` و رویداد مستقل `resource.cleanup_failed` در ممیزی ثبت می‌شود. مدیر باید مسیر فایل باقیمانده را از گزارش سرور بررسی کند.


### از پیش‌نویس تا انتشار

۱. با `POST /api/resources/drafts/` و بدنهٔ `{"title":"طراحی نرم‌افزار"}` پیش‌نویس بسازید. بخشی از پاسخ `201` به این شکل است.

```json
{"id":42,"title":"طراحی نرم‌افزار","status":"draft","language":"","access_policy":null,"version":1}
```

۲. با شناسه و نسخهٔ پاسخ، اطلاعات و فایل را تکمیل کنید. در نمونهٔ زیر از PowerShell و `curl.exe` استفاده شده است. مقدار `$access` توکن ورود است. شناسهٔ دسته و مسیر فایل را مطابق محیط محلی جایگزین کنید.

```powershell
curl.exe -X PATCH "http://localhost:8000/api/resources/42/" -H "Authorization: Bearer $access" -F "version=1" -F "category=5" -F "language=fa" -F "access_policy=public" -F "publication_year=1402" -F "calendar_type=jalali" -F "file_path=@book.pdf"
```

۳. با نسخهٔ دریافتی از ویرایش، درخواست `POST /api/resources/42/publish/` را با بدنهٔ `{"version":2}` بفرستید. بخشی از پاسخ `200` پس از انتشار

```json
{"id":42,"status":"published","version":3,"language":"fa","access_policy":"public","file_type":"pdf"}
```

### قواعد ذخیره و ویرایش

- انتشار به `title`، شناسهٔ `category`، `language`، `access_policy` و فایل معتبر `file_path` نیاز دارد. مقادیر سیاست دسترسی `public`، `members`، `confidential` و `inherit` هستند. برای `inherit` حداقل یک مجموعه لازم است.
- زبان ارسال‌نشده در پیش‌نویس جدید خالی می‌ماند. ویرایش منبع منتشرشده نمی‌تواند عنوان، دسته، زبان یا سیاست دسترسی را پاک کند. برای تغییر وضعیت از عملیات انتشار یا بایگانی استفاده کنید. منبع بایگانی‌شده قابل ویرایش نیست.
- فایل اصلی PDF یا EPUB تا ۵۰ مگابایت و `cover_image` از نوع JPEG، PNG یا WebP تا ۵ مگابایت است. فایل جدید را در همان فیلد بفرستید. آدرس فایل اصلی در پاسخ عمومی برنمی‌گردد.
- فیلدهای تکمیلی شامل `publisher`، `authors`، `translators`، `tags`، `collections`، `description`، `isbn`، `page_count`، `original_language`، `publication_year` و `calendar_type` هستند. `publisher` شناسه و چهار رابطهٔ چندمقداری آرایهٔ شناسه‌ها هستند. در multipart نام هر فیلد چندمقداری را برای هر شناسه تکرار کنید. برای پاک‌کردن رابطه در `PATCH` از `[]` در JSON یا یک مقدار خالی در multipart استفاده کنید.
- **کنترل نسخه** برای ویرایش (`PATCH` و `PUT`)، انتشار (`POST` به مسیر `publish/`) و بایگانی (`DELETE`) الزامی است. در ایجاد منبع، سرور نسخه را با ۱ شروع می‌کند. در عملیات بعدی، آخرین `version` دریافتی را در بدنه بفرستید. در JSON مقدار باید عدد صحیح مثبت باشد. در فرم چندبخشی فقط یک فیلد با ارقام لاتین ارسال کنید.
- هر تغییر موفق نسخه را افزایش می‌دهد. در صورت دریافت `409 version_conflict`، درخواست را با `current_version` به‌صورت خودکار تکرار نکنید. ابتدا منبع را دوباره بخوانید، تغییرات را بررسی کنید و برای بایگانی دوباره تأیید بگیرید.
- سال انتشار اختیاری است. اگر سال وارد شده باشد، `calendar_type` باید `jalali` یا `gregorian` باشد. در ویرایش جزئی تقویم قبلی حفظ می‌شود. حذف تقویم بدون حذف سال، خطای `400` روی `calendar_type` می‌دهد. پیش‌نویس قدیمی با سال بدون تقویم باید پیش از انتشار اصلاح شود.

### سابقهٔ جایگزینی فایل

با تغییر موفق فایل اصلی موجود، رویداد `resource.file_replaced` در همان تراکنش ثبت می‌شود. شناسهٔ منبع، شناسه و نام کاربری عامل، زمان و شمارهٔ نسخهٔ منبع پیش از ویرایش در [گزارش ممیزی](Admin-Reports-API.md) قابل مشاهده‌اند. بارگذاری اولیه، تغییر جلد و ویرایش اطلاعات به‌تنهایی این رویداد را ایجاد نمی‌کنند. در شکست ثبت ممیزی تغییرات برمی‌گردند و فایل قبلی باقی می‌ماند. پس از موفقیت، فایل قبلی پاک می‌شود و سابقه شامل محتوای آن نیست.

### برچسب‌ها و مجموعه‌ها

خواندن برای مهمان و عضو به موارد مرتبط با منابع قابل مشاهده محدود است. مجموعهٔ محرمانه در فهرست عمومی نمایش داده نمی‌شود. نوشتن به دسترسی مدیریت منابع نیاز دارد.

| روش و مسیر | ورودی | پاسخ موفق |
|---|---|---|
| `GET /api/tags/` | بدون پارامتر الزامی | `200` آرایهٔ برچسب‌ها |
| `POST /api/tags/` | `title`، `slug` یکتا و در صورت نیاز `resource_ids` | `201` برچسب |
| `GET /api/tags/{pk}/` | شناسهٔ برچسب | `200` جزئیات |
| `PUT /api/tags/{pk}/` و `PATCH /api/tags/{pk}/` | اطلاعات کامل یا تغییرات برچسب | `200` برچسب به‌روز |
| `DELETE /api/tags/{pk}/` | شناسهٔ برچسب | `204` |
| `GET /api/collections/` | بدون پارامتر الزامی | `200` آرایهٔ مجموعه‌ها |
| `POST /api/collections/` | `title` و در صورت نیاز `description`، `is_confidential` و `resource_ids` | `201` مجموعه |
| `GET /api/collections/{pk}/` | شناسهٔ مجموعه | `200` جزئیات |
| `PUT /api/collections/{pk}/` و `PATCH /api/collections/{pk}/` | اطلاعات کامل یا تغییرات مجموعه | `200` مجموعهٔ به‌روز |
| `DELETE /api/collections/{pk}/` | شناسهٔ مجموعه | `204` |

ارسال `resource_ids` اعضای رابطه را جایگزین می‌کند و نسخهٔ منابعی را که عضویتشان تغییر کرده افزایش می‌دهد. حذف آخرین مجموعهٔ منبع منتشرشده با سیاست `inherit` مجاز نیست.

<a id="files"></a>

## مطالعه، دانلود و نمایش جلد

برای مطالعه و دانلود، توکن دسترسی همان کاربر را در هر دو مرحله بفرستید. در جزئیات منبع، نشانی‌های `online_read_url` و `download_link_url` در صورت مجاز بودن عملیات برمی‌گردند.

| روش و مسیر | ورودی | پاسخ موفق |
|---|---|---|
| `GET /media/resource_covers/{path}` | نشانی `cover_image` با مجوز پیش‌نمایش | `200` تصویر، خارج از پیشوند `/api/` |
| `POST /api/resources/{pk}/read/` | بدنهٔ خالی یا `{}` | `200` شامل `content_url`، `read_ticket`، `expires_in`، `max_range_bytes`، `resource_id`، `version`، `file_type` و `file_size` |
| `GET /api/resources/{pk}/read/content/` | هدرهای `X-Read-Ticket` و `Range` مانند `bytes=0-1023` | `206` قطعهٔ باینری و هدر `Content-Range` |
| `POST /api/resources/{pk}/download-link/` | شناسهٔ منبع منتشرشده | `200` شامل `download_url` و `expires_in` برحسب ثانیه |
| `GET /api/files/download/` | پارامتر `token` موجود در `download_url` و هدر احراز هویت | `200` جریان فایل |

بلیت مطالعه ۳۶۰۰ ثانیه اعتبار دارد. اندازهٔ قطعه را به `max_range_bytes` پاسخ محدود کنید. برای دانلود از نشانی بازگشتی سرور استفاده کنید. نمونهٔ پاسخ صدور لینک

```json
{"download_url":"/api/files/download/?token=<token>","expires_in":60}
```

<a id="admin"></a>

## کاربران، اشتراک و مجوزها

فهرست طرح‌ها عمومی است. مشاهدهٔ اشتراک خود به ورود نیاز دارد. همهٔ مسیرها با پیشوند `/api/admin/` فقط برای مدیر هستند. فهرست‌های صفحه‌بندی‌شدهٔ مدیریتی از `page` و `page_size` با مقدار پیش‌فرض ۲۰ و سقف ۱۰۰ پشتیبانی می‌کنند. قالب پاسخ آن‌ها `count`، `next`، `previous` و `results` است.

### حساب‌ها و اشتراک

| روش و مسیر | ورودی | پاسخ موفق |
|---|---|---|
| `GET /api/subscription-plans/` | بدون پارامتر الزامی | `200` شامل `results` از طرح‌های فعال |
| `GET /api/subscriptions/me/` | حساب واردشده | `200` شامل `has_subscription` و `subscription` |
| `GET /api/admin/users/` | `search` برای نام کاربری یا ایمیل، `role` و `account_status` | `200` کاربران صفحه‌بندی‌شده |
| `PATCH /api/admin/users/{pk}/` | `role` یا `account_status` یا هر دو | `200` حساب به‌روز، تغییر حساب خود مدیر مجاز نیست |
| `GET /api/admin/subscriptions/` | فیلتر اختیاری `user_id` | `200` اشتراک‌های صفحه‌بندی‌شده |
| `POST /api/admin/subscriptions/` | `user_id` و `plan_id` عددی، هدر `Idempotency-Key` | `201` اشتراک فعال‌شده |
| `POST /api/admin/subscriptions/{pk}/renew/` | `{}` یا `plan_id` عددی، هدر `Idempotency-Key` | `200` اشتراک و `renewal_base` |
| `POST /api/admin/subscriptions/{pk}/cancel/` | `{}` | `200` اشتراک لغوشده |
| `GET /api/admin/subscription-plans/{pk}/collections/` | شناسهٔ طرح | `200` شامل `plan_id` و `collection_ids` |
| `PUT /api/admin/subscription-plans/{pk}/collections/` | `previous_collection_ids` از خواندن قبلی و `collection_ids` جدید | `200` پوشش جدید، در تعارض `409 coverage_changed` |

نقش‌های قابل تخصیص `MEMBER`، `RESEARCHER`، `LIBRARIAN` و `ADMIN` هستند. وضعیت حساب `active`، `inactive` یا `blocked` است.

برای فعال‌سازی و تمدید، یک کلید غیرخالی تا ۱۲۸ نویسه بفرستید. در تکرار همان درخواست از همان کلید و در عملیات جدید از کلید جدید استفاده کنید. استفادهٔ مجدد با دادهٔ متفاوت به `409 idempotency_conflict` می‌انجامد.

نمونهٔ درخواست فعال‌سازی اشتراک با بدنهٔ JSON

```http
POST /api/admin/subscriptions/ HTTP/1.1
Host: localhost:8000
Authorization: Bearer <access>
Content-Type: application/json
Idempotency-Key: 36619c6a-c29b-4aaa-ac25-34944c359118

{"user_id":7,"plan_id":2}
```

بخشی از پاسخ `201`

```json
{"id":18,"user":{"id":7,"username":"reader"},"plan":{"id":2},"status":"active"}
```

اگر کاربر اشتراک جاری نداشته باشد، پاسخ `GET /api/subscriptions/me/` همچنان `200` است.

```json
{"has_subscription":false,"subscription":null}
```

### مجوزهای اختصاصی

| روش و مسیر | ورودی | پاسخ موفق |
|---|---|---|
| `GET /api/admin/groups/` | صفحه‌بندی | `200` گروه‌ها با `id` و `name` |
| `GET /api/admin/permissions/` | `user_id`، `group_id`، `resource_id`، `collection_id`، `permission_type` و `is_active` | `200` مجوزهای صفحه‌بندی‌شده |
| `POST /api/admin/permissions/` | یک دریافت‌کننده، یک هدف و نوع مجوز | `201` یک شیء برای `permission_type` یا آرایه برای `permission_types` |
| `POST /api/admin/permissions/{pk}/revoke/` | شناسهٔ مجوز و `{}` | `200` مجوز لغوشده با `revoked_at` و `revoked_by` |

- دقیقاً یکی از `user_id` و `group_id` و دقیقاً یکی از `resource_id` و `collection_id` را بفرستید.
- از `permission_type` یا آرایهٔ غیرخالی و بدون تکرار `permission_types` استفاده کنید. مقادیر معتبر `view_metadata`، `preview`، `online_read` و `download` هستند.
- `start_date` به‌طور پیش‌فرض زمان فعلی سرور است. `end_date` می‌تواند `null` باشد و در صورت تعیین باید پس از شروع باشد. برای تشخیص وضعیت زمانی از `status` با مقادیر `scheduled`، `active`، `expired` یا `revoked` استفاده کنید.

نمونهٔ اعطای دو مجوز در یک درخواست `POST /api/admin/permissions/`

```json
{"user_id":7,"resource_id":42,"permission_types":["online_read","download"],"end_date":null}
```

بخشی از پاسخ `201`

```json
[
  {"id":91,"permission_type":"online_read","status":"active"},
  {"id":92,"permission_type":"download","status":"active"}
]
```

<a id="reports"></a>

## گزارش‌های مدیریتی

هر سه مسیر به `date_from` و `date_to` با تاریخ میلادی `YYYY-MM-DD` نیاز دارند. هر دو روز بر اساس منطقهٔ زمانی تهران در بازه‌اند. نمونهٔ بازه `?date_from=2026-12-01&date_to=2026-12-31` است.

| روش و مسیر | ورودی اضافه | پاسخ موفق |
|---|---|---|
| `GET /api/admin/reports/summary/` | ندارد | `200` شامل `generated_at`، آمار جاری `current` و آمار بازه `period` |
| `GET /api/admin/reports/popular-resources/` | صفحه‌بندی و `ordering` بر اساس `page_views`، `reading_starts` یا `successful_downloads` | `200` منابع پرطرفدار و شمارنده‌ها |
| `GET /api/admin/audit-logs/` | صفحه‌بندی، `actor_id`، `action_type` و `ordering` بر اساس `created_at` | `200` رویدادهای مدیریتی و نتیجهٔ عملیات |

برای مرتب‌سازی نزولی پیشوند `-` بگذارید، مانند `ordering=-page_views`.

<a id="errors"></a>

## پاسخ‌های خطا

پیش از نمایش خطا، وضعیت HTTP و در صورت وجود `code` را بررسی کنید. برای پیام فیلدی ابتدا `errors` و سپس فیلدهای سطح اول را بخوانید. برخی پاسخ‌ها تنها `detail` دارند. برای `204` بدنهٔ JSON نخوانید.

| وضعیت | نمونه و رفتار کلاینت |
|---|---|
| `400` | ورودی نامعتبر یا منبع ناقص. خطا را کنار فیلد مربوط نمایش دهید. |
| `401` | اطلاعات ورود یا توکن پذیرفته نشده است. هنگام خطای ورود، درخواست تمدید توکن نفرستید. |
| `403` | نقش یا مجوز لازم وجود ندارد. |
| `404` | شیء موجود نیست یا برای درخواست‌کننده قابل مشاهده نیست. |
| `409` | بر اساس `code` عمل کنید. تعارض نسخه، هشدار شباهت و مجوز تکراری رفتار متفاوت دارند. |
| `410` | لینک یا بلیت منقضی شده یا نسخهٔ منبع تغییر کرده است. دوباره مجوز و نشانی را دریافت کنید. |
| `416` | بازهٔ درخواست مطالعه خارج از فایل است. |
| `429` | محدودیت تعداد درخواست‌ها یا قفل موقت ورود. زمان انتظار را از پاسخ بخوانید. |

**انتشار ناقص** با وضعیت `400` برای منبعی که فقط زبان و سیاست دسترسی را ندارد

```json
{
  "detail": "Resource cannot be published.",
  "code": "resource_validation_failed",
  "errors": {
    "language": ["Language is required."],
    "access_policy": ["Access policy is required."]
  }
}
```

**فایل تکراری** با وضعیت `400` در ثبت منبع، پیش‌نویس یا جایگزینی فایل. در این سه مسیر خطای هر فیلد در `errors` قرار می‌گیرد. پیام `errors.file_path` را کنار ورودی فایل اصلی نمایش دهید.

```json
{
  "code": "validation_error",
  "detail": "ورودی نامعتبر است.",
  "errors": {"file_path": ["This file has already been uploaded."]}
}
```

**عنوان یا ISBN مشابه** با وضعیت `409`. فقط پس از تأیید کاربر، همان درخواست را با `confirm_similar=true` تکرار کنید. تأیید، محدودیت فایل تکراری با SHA-256 یکسان را برنمی‌دارد.

```json
{"code":"similar_resource","detail":"منبعی با مشخصات مشابه وجود دارد. ادامه می‌دهید؟","matches":["title","isbn"]}
```

**نسخهٔ غایب یا نامعتبر** با وضعیت `400`. نمونه‌هایی از ورودی نامعتبر شامل `null`، صفر، عدد اعشاری و رشتهٔ `"3"` در JSON هستند.

```json
{
  "code": "invalid_version",
  "detail": "Version must be a positive integer.",
  "errors": {"version": ["Version must be a positive integer."]}
}
```

**تعارض نسخه** با وضعیت `409` در ویرایش، انتشار یا بایگانی. منبع را دوباره بخوانید و پیش از ارسال مجدد، تغییرات را بررسی کنید.

```json
{"code":"version_conflict","detail":"The resource has changed. Refresh and retry.","current_version":4}
```

<a id="references"></a>

## اسناد تکمیلی و وضعیت پیاده‌سازی

| موضوع | مرجع | وضعیت |
|---|---|---|
| قواعد دسترسی | [ماتریس دسترسی](Access-Matrix-Sprint3.md) · [پوشش مجموعه‌های طرح](Plan-Collections.md) | جزئیات نقش، اشتراک و مجوز |
| مطالعهٔ آنلاین | [قرارداد خوانشگر](Online-Reader-API.md) · [OpenAPI](online-reader.openapi.json) | مسیرهای مطالعه فعال‌اند |
| آمار و ممیزی | [قرارداد گزارش‌ها](Admin-Reports-API.md) · [OpenAPI](admin-reports.openapi.json) | مسیرهای گزارش فعال‌اند |
| پردازش فایل و استخراج متن | [قرارداد پردازش](File-Processing-API.md) · [OpenAPI](file-processing.openapi.json) | پیشنهادی، مسیرهای مستقل پردازش هنوز در [مسیرهای منابع](../resources/urls.py) ثبت نشده‌اند |

برای تغییر قرارداد، مسیر، روش HTTP، ورودی، پاسخ موفق و خطاهای همان عملیات را همراه با تست‌های مرتبط به‌روز کنید. پیگیری این سند در [ایشیو ۱۳۸](https://github.com/mhbmj/NinjaCoders/issues/138) انجام می‌شود.
