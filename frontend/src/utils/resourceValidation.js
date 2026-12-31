/**
 * قواعد اعتبارسنجی فرم ثبت منبع (TASK-FE-05)
 *
 * این ماژول فقط منطق «خالص» را نگه می‌دارد تا مستقل از React قابل تست باشد.
 * قواعد پسماند/MIME/حجم آینه‌ی الزامات SRS هستند:
 *   SR-RES-03 (اعتبارسنجی ساختاری فایل و رد پسوندهای غیر PDF/EPUB)
 *   SR-RES-04 (سقف مجاز ۵۰ مگابایت)
 *   SR-RES-01 (الزامی بودن عنوان، فایل، زبان، دسته‌بندی و سیاست دسترسی)
 */

// ---------------------------------------------------------------- محدودیت‌ها

export const MAX_RESOURCE_FILE_BYTES = 50 * 1024 * 1024 // ۵۰ مگابایت — SR-RES-04
export const MAX_COVER_IMAGE_BYTES = 5 * 1024 * 1024 // ۵ مگابایت

export const ALLOWED_DOCUMENT_EXTENSIONS = ['.pdf', '.epub']
export const ALLOWED_DOCUMENT_MIME_TYPES = ['application/pdf', 'application/epub+zip']

export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp']
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// ---------------------------------------------------------------- گزینه‌های دراپ‌داون

export function validatePageCount(value) {
  if (value == null || value === '') return ''
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 2147483647) {
    return 'تعداد صفحات باید عدد صحیح مثبت و در محدودهٔ مجاز باشد.'
  }
  return ''
}

export const LANGUAGE_OPTIONS = [
  { value: 'fa', label: 'فارسی' },
  { value: 'en', label: 'انگلیسی' },
  { value: 'ar', label: 'عربی' },
  { value: 'fr', label: 'فرانسوی' },
  { value: 'de', label: 'آلمانی' },
  { value: 'other', label: 'سایر زبان‌ها' },
]

export const CATEGORY_OPTIONS = [
  { value: 'book', label: 'کتاب' },
  { value: 'thesis', label: 'پایان‌نامه / رساله' },
  { value: 'article', label: 'مقاله' },
  { value: 'report', label: 'گزارش پژوهشی' },
  { value: 'standard', label: 'استاندارد / آیین‌نامه' },
]

export const ACCESS_POLICY_OPTIONS = [
  { value: 'inherit', label: 'ارث‌بری از مجموعه‌ها' },
  { value: 'public', label: 'عمومی — قابل مشاهده برای همه' },
  { value: 'members', label: 'فقط اعضای کتابخانه' },
  { value: 'confidential', label: 'محرمانه — نیازمند مجوز صریح' },
]

export const CALENDAR_OPTIONS = [
  { value: 'jalali', label: 'شمسی' },
  { value: 'gregorian', label: 'میلادی' },
]

export const STATUS_OPTIONS = [
  { value: 'published', label: 'انتشار فوری' },
  { value: 'draft', label: 'ذخیره به‌عنوان پیش‌نویس' },
]

// ---------------------------------------------------------------- کمکی‌ها

/** پسوند فایل را با نقطه و با حروف کوچک برمی‌گرداند؛ در نبود پسوند رشته خالی. */
export const getExtension = (fileName = '') => {
  const dotIndex = fileName.lastIndexOf('.')
  if (dotIndex === -1 || dotIndex === fileName.length - 1) return ''
  return fileName.slice(dotIndex).toLowerCase()
}

/** حجم بایت را به رشته خوانا تبدیل می‌کند. */
export const formatFileSize = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '۰ کیلوبایت'
  const units = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const rounded = value >= 10 || unitIndex === 0 ? Math.round(value) : Math.round(value * 10) / 10
  return `${new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(rounded)} ${units[unitIndex]}`
}

/** رشته نویسندگان را بر اساس کاما فارسی/لاتین (و خط جدید) به آرایه تمیزشده تبدیل می‌کند. */
export const splitAuthors = (rawAuthors = '') =>
  String(rawAuthors)
    .split(/[,،;\n]/)
    .map((name) => name.trim())
    .filter(Boolean)

// ---------------------------------------------------------------- اعتبارسنجی فایل‌ها

/**
 * اعتبارسنجی فایل اصلی منبع (PDF/EPUB).
 * @returns {string} پیام خطای فارسی یا رشته خالی در صورت معتبر بودن
 */
export const validateDocumentFile = (file) => {
  if (!file) return 'بارگذاری فایل اصلی منبع الزامی است.'

  const extension = getExtension(file.name)
  if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(extension)) {
    return 'فقط فایل‌های PDF و EPUB قابل بارگذاری هستند.'
  }

  // برخی مرورگرها type را خالی می‌فرستند؛ فقط وقتی مقدار دارد و ناسازگار است رد می‌کنیم.
  if (file.type && !ALLOWED_DOCUMENT_MIME_TYPES.includes(file.type)) {
    return 'نوع واقعی فایل با فرمت‌های مجاز (PDF/EPUB) هم‌خوانی ندارد.'
  }

  if (!file.size) return 'فایل انتخاب‌شده خالی است.'

  if (file.size > MAX_RESOURCE_FILE_BYTES) {
    return `حجم فایل ${formatFileSize(file.size)} است و از سقف مجاز ۵۰ مگابایت بیشتر است.`
  }

  return ''
}

/**
 * اعتبارسنجی تصویر جلد (اختیاری).
 * @returns {string} پیام خطای فارسی یا رشته خالی در صورت معتبر بودن
 */
export const validateCoverImage = (file) => {
  if (!file) return ''

  const extension = getExtension(file.name)
  if (!ALLOWED_IMAGE_EXTENSIONS.includes(extension)) {
    return 'تصویر جلد باید یکی از فرمت‌های JPG، PNG یا WebP باشد.'
  }

  if (file.type && !ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
    return 'نوع واقعی تصویر جلد با فرمت‌های مجاز هم‌خوانی ندارد.'
  }

  if (!file.size) return 'تصویر جلد انتخاب‌شده خالی است.'

  if (file.size > MAX_COVER_IMAGE_BYTES) {
    return `حجم تصویر جلد ${formatFileSize(file.size)} است و از سقف مجاز ۵ مگابایت بیشتر است.`
  }

  return ''
}

/**
 * بررسی بهترین‌تلاش امضای بایت‌های هدر فایل تا فایلی که پسوندش دستکاری شده
 * پیش از ارسال به سرور گرفته شود (همتای کلاینتی SR-RES-03).
 * اگر خواندن فایل ممکن نباشد (مثلاً محیط تست) خطایی برنمی‌گرداند.
 * @returns {Promise<string>} پیام خطا یا رشته خالی
 */
export const sniffFileSignature = async (file) => {
  if (!file || typeof file.slice !== 'function') return ''
  const extension = getExtension(file.name)

  try {
    const buffer = file.slice(0, 8)
    if (typeof buffer.arrayBuffer !== 'function') return ''
    const head = new Uint8Array(await buffer.arrayBuffer())
    if (head.length < 4) return ''

    if (extension === '.pdf') {
      const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46 // %PDF
      return isPdf ? '' : 'محتوای فایل با پسوند PDF هم‌خوانی ندارد؛ احتمال دستکاری پسوند وجود دارد.'
    }

    if (extension === '.epub') {
      const isZip = head[0] === 0x50 && head[1] === 0x4b // PK (EPUB یک آرشیو ZIP است)
      return isZip ? '' : 'محتوای فایل با پسوند EPUB هم‌خوانی ندارد؛ احتمال دستکاری پسوند وجود دارد.'
    }

    return ''
  } catch {
    return ''
  }
}

// ---------------------------------------------------------------- اعتبارسنجی فرم

const NUMBER_PATTERN = /^\d+$/

/**
 * اعتبارسنجی کامل فرم ثبت منبع.
 * @param {object} values مقادیر فیلدهای متنی (با کلیدهای snake_case هم‌راستا با API)
 * @param {{ file?: File|null, coverImage?: File|null }} files
 * @returns {Record<string, string>} نگاشت نام فیلد به پیام خطا
 */
export const validateResourceForm = (values = {}, files = {}) => {
  const errors = {}

  if (!values.title?.trim()) {
    errors.title = 'عنوان منبع الزامی است.'
  } else if (values.title.trim().length < 2) {
    errors.title = 'عنوان باید حداقل ۲ نویسه باشد.'
  }



  if (!values.language) errors.language = 'انتخاب زبان منبع الزامی است.'
  const pageError = validatePageCount(values.page_count)
  if (pageError) errors.page_count = pageError
  if (!values.category) errors.category = 'انتخاب دسته‌بندی الزامی است.'
  if (values.status !== 'draft' && values.access_policy === 'inherit' && !values.collections?.length) {
    errors.collections = 'برای ارث‌بری دسترسی، حداقل یک مجموعه انتخاب کنید.'
  }
  if (!values.access_policy) errors.access_policy = 'انتخاب سیاست دسترسی الزامی است.'

  if (values.publication_year) {
    if (!['jalali', 'gregorian'].includes(values.calendar_type)) errors.calendar_type = 'نوع تقویم را انتخاب کنید.'
    const year = String(values.publication_year).trim()
    if (!NUMBER_PATTERN.test(year)) {
      errors.publication_year = 'سال انتشار باید عدد باشد.'
    } else if (Number(year) < 1000 || Number(year) > 2200) {
      errors.publication_year = 'سال انتشار باید یک سال چهاررقمی معتبر باشد.'
    }
  }

  if (values.isbn) {
    const normalized = String(values.isbn).replace(/[-\s]/g, '')
    const isIsbn10 = /^\d{9}[\dXx]$/.test(normalized)
    const isIsbn13 = /^\d{13}$/.test(normalized)
    if (!isIsbn10 && !isIsbn13) {
      errors.isbn = 'شابک باید ۱۰ یا ۱۳ رقم باشد (خط تیره مجاز است).'
    }
  }

  const documentError = validateDocumentFile(files.file)
  if (documentError) errors.file = documentError

  const coverError = validateCoverImage(files.coverImage)
  if (coverError) errors.cover_image = coverError

  return errors
}

// ---------------------------------------------------------------- ساخت بدنه درخواست

/**
 * ساخت FormData برای ارسال multipart/form-data به `POST /api/resources/`.
 *
 * هم‌راستا با قرارداد `ResourceSerializer` (PR #12):
 *  - فایل اصلی با کلید `file_path` ارسال می‌شود (FileField سمت سرور).
 *  - `file_type` الزامی است و باید با پسوند فایل بخواند (`pdf`/`epub`).
 *  - نویسندگان به‌صورت آرایه‌ی ID عددی (`authors`) ارسال می‌شوند تا رابطه‌ی
 *    چندبه‌چند (`resource_authors`) در سمت سرور قابل نگاشت باشد.
 */
export const buildResourceFormData = (values = {}, files = {}) => {
  const formData = new FormData()

  const appendIfPresent = (key, value) => {
    const trimmed = typeof value === 'string' ? value.trim() : value
    if (trimmed !== '' && trimmed !== null && trimmed !== undefined) {
      formData.append(key, trimmed)
    }
  }

  appendIfPresent('title', values.title)
  splitAuthors(values.authors).forEach((author) => formData.append('authors', author))
  appendIfPresent('publisher', values.publisher)
  appendIfPresent('publication_year', values.publication_year)
  if (values.publication_year) appendIfPresent('calendar_type', values.calendar_type)
  appendIfPresent('language', values.language)
  appendIfPresent('original_language', values.original_language)
  appendIfPresent('page_count', values.page_count)
  values.tags?.forEach(id => formData.append('tags', id))
  values.collections?.forEach(id => formData.append('collections', id))
  values.translators?.forEach(id => formData.append('translators', id))
  appendIfPresent('category', values.category)
  appendIfPresent('access_policy', values.access_policy)
  appendIfPresent('isbn', values.isbn)
  appendIfPresent('description', values.description)
  appendIfPresent('status', values.status)

  if (files.file) {
    formData.append('file_path', files.file)
    formData.append('file_type', getExtension(files.file.name).replace('.', ''))
  }
  if (files.coverImage) formData.append('cover_image', files.coverImage)

  return formData
}

// ---------------------------------------------------------------- خطاهای سرور

/** فیلدهایی که خطای سرورشان را مستقیم زیر همان ورودی نشان می‌دهیم. */
const SERVER_FIELD_KEYS = [
  'page_count',
  'original_language',
  'translators',
  'tags',
  'collections',
  'title',
  'authors',
  'publisher',
  'publication_year',
  'calendar_type',
  'language',
  'category',
  'access_policy',
  'isbn',
  'description',
  'status',
  'file',
  'file_path',
  'cover_image',
]

const toMessage = (value) => {
  if (!value) return ''
  if (Array.isArray(value)) return value.filter(Boolean).join(' ')
  if (typeof value === 'string') return value
  return ''
}

/**
 * پاسخ خطای DRF را به دو بخش تقسیم می‌کند: خطاهای هر فیلد و خطای کلی.
 * پیام‌های تکراری‌بودن هش فایل (SR-RES-07) معمولاً در non_field_errors می‌آیند.
 * @returns {{ fieldErrors: Record<string,string>, formError: string }}
 */
export const mapServerErrors = (data) => {
  const fieldErrors = {}
  let formError = ''

  if (!data) return { fieldErrors, formError }

  if (typeof data === 'string') {
    return { fieldErrors, formError: data }
  }

  Object.entries(data).forEach(([key, value]) => {
    const message = toMessage(value)
    if (!message) return
    if (SERVER_FIELD_KEYS.includes(key)) {
      const field = key === 'file_path' ? 'file' : key
      fieldErrors[field] = field === 'file' && message === 'This file has already been uploaded.'
        ? 'این فایل قبلاً ثبت شده است.'
        : message
    } else if (!formError) {
      formError = message
    }
  })

  return { fieldErrors, formError }
}
