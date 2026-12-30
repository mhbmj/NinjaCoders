# NinjaCoders | کتابخانهٔ دیجیتال

پروژهٔ درس مهندسی نرم‌افزار برای بایگانی، جست‌وجو و مدیریت دسترسی به منابع دیجیتال کتابخانه. رابط فارسی با React و Vite، API با Django REST Framework و پایگاه داده با PostgreSQL توسعه داده می‌شود.

## اجرای محلی در ویندوز

پیش‌نیازها شامل Python، PostgreSQL و Node.js همراه با npm است. دستورها را در PowerShell از پوشه‌ای اجرا کنید که فایل `manage.py` در آن قرار دارد.

### ۱. پایگاه داده و تنظیمات

در pgAdmin یک نقش محلی به نام `library_user` با اجازهٔ ورود و رمز دلخواه بسازید. سپس یک پایگاه داده به نام `library_db` با مالکیت همین نقش ایجاد کنید. اگر این دو از قبل وجود دارند، از تنظیمات همان پایگاه داده استفاده کنید.

برای اولین راه‌اندازی، فایل تنظیمات محلی را بسازید:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
python -c "import secrets; print(secrets.token_hex(48))"
```

خروجی دستور دوم را در فایل `.env` مقابل `DJANGO_SECRET_KEY=` قرار دهید. مقابل `DB_PASSWORD=` رمز نقش PostgreSQL را وارد کنید. اگر نام کاربر، پایگاه داده، میزبان یا پورت محلی متفاوت است، مقادیر `DB_USER`، `DB_NAME`، `DB_HOST` و `DB_PORT` را هم تنظیم کنید.

### ۲. اجرای بک‌اند

```powershell
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe manage.py check
.\venv\Scripts\python.exe manage.py migrate
.\venv\Scripts\python.exe manage.py runserver
```

اگر محیط مجازی را قبلاً با نام `.venv` ساخته‌اید، مرحلهٔ ساخت را رد کنید و در دستورها از `.\.venv\Scripts\python.exe` استفاده کنید. ترمینال سرور را باز بگذارید. آدرس پایهٔ API در اجرای محلی `http://localhost:8000/api` است.

### ۳. اجرای فرانت

در ترمینال دوم، از ریشهٔ مخزن اجرا کنید:

```powershell
cd frontend
npm ci
npm run dev
```

صفحهٔ ورود در [localhost:5173/login](http://localhost:5173/login) باز می‌شود. برای پایگاه دادهٔ تازه، ابتدا از [صفحهٔ ثبت‌نام](http://localhost:5173/register) یک حساب محلی بسازید. آدرس API فرانت با متغیر `VITE_API_URL` قابل تنظیم است.

## بررسی فرانت پیش از PR

از پوشهٔ `frontend` اجرا کنید:

```powershell
npm test
npm run build
```

برای بررسی ورود در مرورگر، در تب Network درخواست‌های Fetch/XHR را ببینید. پس از ورود موفق، وقتی access token منقضی و refresh token معتبر است، درخواست پروفایل ابتدا پاسخ 401 می‌گیرد. سپس فرانت توکن را با `POST /api/auth/token/refresh/` تمدید می‌کند و `GET /api/auth/me/` را دوباره می‌فرستد. پاسخ موفق هر دو درخواست 200 است.

## مستندات پروژه

- [راهنمای API کتابخانه، مسیرها، نمونهٔ درخواست و پاسخ و خطاها](docs/api-contracts.md)
- [قرارداد پیشنهادی مطالعهٔ آنلاین PDF و EPUB](docs/Online-Reader-API.md) · [OpenAPI](docs/online-reader.openapi.json)
- [قرارداد پیشنهادی وضعیت پردازش فایل و اجرای مجدد استخراج متن](docs/File-Processing-API.md) · [OpenAPI](docs/file-processing.openapi.json)
- [قرارداد پیشنهادی آمار مدیریتی، منابع پرمراجعه و ممیزی](docs/Admin-Reports-API.md) · [OpenAPI](docs/admin-reports.openapi.json)
- [سند نیازمندی‌ها](docs/SRS.md)
- [نمودار مدل دادهٔ اسپرینت دوم](docs/ERD-Sprint2.png)
- [فایل قابل ویرایش نمودار در draw.io](docs/ERD-Sprint2.drawio)
