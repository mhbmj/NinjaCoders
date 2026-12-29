import useFormFocus from '../hooks/useFormFocus'
import ActionIcon from '../components/ActionIcon'
import ConfirmDialog from '../components/ConfirmDialog'
import ResourceGroups from '../components/ResourceGroups'
import GlassSelect from '../components/GlassSelect'
import LoadingDots from '../components/LoadingDots'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'
import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  AlertCircle, BookOpen, Building2, FileText, ImagePlus, Info,
  RotateCcw, Save, Send, ShieldCheck, Upload, UserRound,
} from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'
import useLookupOptions from '../hooks/useLookupOptions'
import BookMetadataFields from '../components/BookMetadataFields'
import {
  ACCESS_POLICY_OPTIONS,
  CALENDAR_OPTIONS,
  LANGUAGE_OPTIONS,
  MAX_RESOURCE_FILE_BYTES,
  MAX_COVER_IMAGE_BYTES,
  validateCoverImage,
  STATUS_OPTIONS,
  buildResourceFormData,
  validateDocumentFile,
  formatFileSize,
  mapServerErrors,
  validateResourceForm,
} from '../utils/resourceValidation'

const INITIAL_VALUES = {
  title: '',
  description: '',
  authors: [],
  translators: [],
  tags: [],
  collections: [],
  page_count: '',
  original_language: '',
  publisher: '',
  publication_year: '',
  calendar_type: 'jalali',
  language: 'fa',
  category: '',
  isbn: '',
  access_policy: 'public',
  status: 'published',
  file: null,
  cover_image: null,
}

const FieldError = ({ name, message }) => {
  if (!message) return null
  return (
    <p
      id={name + '-error'}
      role="alert"
      className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold"
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{message}</span>
    </p>
  )
}

const Label = ({ htmlFor, children, required = false }) => (
  <label htmlFor={htmlFor} className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
    {children} {required && <span className="text-indigo-700 dark:text-cyan-300">*</span>}
  </label>
)

function SectionHeading({ icon: Icon, title }) {
  return (
    <h2 className="mb-6 flex items-center gap-2.5 text-lg font-bold">
      <Icon aria-hidden="true" size={21} className="shrink-0 text-indigo-700 dark:text-cyan-300" />
      {title}
    </h2>
  )
}

function UploadField({ name, file, error, onSelect, disabled }) {
  const cover = name === 'cover_image'
  const input = useRef(null)
  const preview = useRef(null)
  const [dragging, setDragging] = useState(false)
  const Icon = cover ? ImagePlus : file ? FileText : Upload
  const label = cover ? 'تصویر جلد' : 'فایل اصلی منبع'
  const limit = formatFileSize(cover ? MAX_COVER_IMAGE_BYTES : MAX_RESOURCE_FILE_BYTES)
  const showPreview = cover && file && !error && typeof URL.createObjectURL === 'function'

  useEffect(() => {
    if (!showPreview) return
    const url = URL.createObjectURL(file)
    preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file, showPreview])

  function remove() {
    input.current.value = ''
    onSelect(name, null)
    input.current.focus()
  }

  return (
    <div className="flex min-w-0 flex-col">
      <div className="mb-2 flex items-center justify-between gap-2 text-sm">
        <label htmlFor={name} className="font-semibold">{label}
          {!cover && <span className="text-indigo-700 dark:text-cyan-300"> *</span>}
        </label>
        {cover && <span className="text-xs text-slate-600 dark:text-slate-300">اختیاری</span>}
      </div>
      <input ref={input} id={name} name={name} type="file" className="sr-only"
        data-testid={cover ? 'cover-input' : 'resource-file-input'}
        accept={cover ? 'image/png,image/jpeg,image/webp' : '.pdf,.epub,application/pdf,application/epub+zip'}
        aria-label={'انتخاب ' + label} aria-required={!cover} aria-invalid={Boolean(error)}
        aria-describedby={name + (error ? '-error' : '-hint')}
        onChange={event => {
          const selected = event.target.files?.[0]
          if (selected) onSelect(name, selected)
        }} />
      <div className={`file-focus relative flex flex-1 items-center rounded-2xl border border-dashed transition-colors
        ${cover ? 'min-h-48' : 'min-h-32'}
        ${error ? 'border-rose-500 dark:border-rose-400' : dragging
          ? 'border-indigo-600 bg-stone-100 dark:border-cyan-300 dark:bg-zinc-700'
          : 'border-stone-300 bg-stone-50/70 hover:border-indigo-500 dark:border-zinc-600 dark:bg-black/10 dark:hover:border-cyan-300'}`}
        onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault()
          setDragging(false)
          const selected = event.dataTransfer.files?.[0]
          if (selected && !disabled) {
            input.current.value = ''
            onSelect(name, selected)
          }
        }}>
        <label htmlFor={name} className={`flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-3 self-stretch p-4 text-center
          ${cover ? '' : 'sm:flex-row sm:gap-5 sm:text-right'} ${file ? 'pt-14' : ''} ${!cover && file ? 'sm:pl-16 sm:pt-4' : ''}`}>
          {showPreview ? (
            <img ref={preview} alt="پیش‌نمایش جلد" title={file.name} className="pointer-events-none max-h-44 max-w-full rounded-lg object-contain lg:max-h-48" />
          ) : (
            <Icon aria-hidden="true" strokeWidth={1.5} className="pointer-events-none size-8 shrink-0 text-stone-500 dark:text-zinc-300" />
          )}
          <span className="pointer-events-none min-w-0 max-w-full space-y-1 text-sm leading-6">
            {file && !showPreview && <bdi className="block truncate font-bold" title={file.name}>{file.name}</bdi>}
            <span className="block font-bold text-indigo-700 dark:text-cyan-300">
              {cover ? (file ? 'تغییر تصویر جلد' : 'انتخاب تصویر جلد') : (file ? 'تغییر فایل' : 'انتخاب فایل')}
              {!file && !cover && <span className="hidden font-normal text-slate-700 dark:text-slate-200 sm:inline"> یا فایل را اینجا رها کنید</span>}
            </span>
            <span id={name + '-hint'} className="block text-xs leading-6 text-slate-600 dark:text-slate-300">
              {file ? formatFileSize(file.size) : <><bdi dir="ltr">{cover ? 'JPG, PNG, WebP' : 'PDF, EPUB'}</bdi> تا {limit}</>}
            </span>
          </span>
        </label>
        {file && <div className="absolute left-2 top-2">
          <ActionIcon action="delete" label={cover ? 'حذف تصویر جلد' : 'حذف فایل'} onClick={remove} disabled={disabled} />
        </div>}
      </div>
      <FieldError name={name} message={error} />
    </div>
  )
}

const CreateResource = () => {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [values, setValues] = useState(INITIAL_VALUES)
  const [fieldErrors, setFieldErrors] = useState({})
  const [banner, setBanner] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [confirmReset, setConfirmReset] = useState(false)
  const [categories, setCategories] = useState([])
  const [categoriesState, setCategoriesState] = useState('loading')
  const [authors, authorStatus] = useLookupOptions('/authors/?is_author=true')
  const [publishers, publisherStatus] = useLookupOptions('/publishers/')

  const [formRef, focusAfterRender] = useFormFocus()
  const validation = name => ({
    'aria-invalid': Boolean(fieldErrors[name]),
    'aria-required': ['title', 'category', 'language', 'access_policy'].includes(name) || undefined,
    'aria-describedby': fieldErrors[name] ? name + '-error' : undefined,
  })

  /* ---------------------------------- دسته‌بندی‌ها --------------------------------- */
  useEffect(() => {
    let isActive = true

    const fetchCategories = async () => {
      try {
        const response = await axiosClient.get('/categories/')
        const data = response?.data
        const list = Array.isArray(data) ? data : data?.results || data?.data || []
        if (!isActive) return
        setCategories(
          list.map((item) => ({
            id: item.id,
            label: item.title || item.name || `دسته‌بندی ${item.id}`,
          }))
        )
        setCategoriesState('ready')
      } catch {
        if (!isActive) return
        setCategoriesState('error')
      }
    }

    fetchCategories()
    return () => {
      isActive = false
    }
  }, [])

  /* ---------------------------------- کمک‌تابع‌ها ---------------------------------- */
  const setField = (name, value) => {
    setValues((prev) => ({ ...prev, [name]: value }))
    setFieldErrors((prev) => {
      if (!prev[name]) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  const handleChange = (event) => {
    const { name, value } = event.target
    setField(name, name === 'publication_year' || name === 'isbn' ? toAsciiDigits(value) : value)
  }

  function selectFile(name, file) {
    const error = !file ? '' : name === 'file' ? validateDocumentFile(file) : validateCoverImage(file)
    setValues(prev => ({ ...prev, [name]: file }))
    setFieldErrors(prev => ({ ...prev, [name]: error }))
  }

  const handleReset = () => {
    setConfirmReset(false)
    setValues(INITIAL_VALUES)
    setFieldErrors({})
    setBanner(null)
    setUploadProgress(0)
    formRef.current.elements.file.value = ''
    formRef.current.elements.cover_image.value = ''
    toast.success('فرم پاک شد.')
  }

  /* ------------------------------------ ارسال ------------------------------------ */
  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isLoading) return

    const files = { file: values.file, coverImage: values.cover_image }
    const clientErrors = validateResourceForm(values, files)
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      focusAfterRender()
      setBanner(null)
      toast.error('لطفاً خطاهای مشخص‌شده در فرم را اصلاح کنید.')
      return
    }

    setFieldErrors({})
    setBanner(null)
    setIsLoading(true)
    setUploadProgress(0)

    try {
      const formData = buildResourceFormData(values, files)
      const { data } = await axiosClient.post('/resources/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          if (progressEvent?.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total)
            setUploadProgress(Math.min(99, Math.max(1, percent)))
          }
        },
      })

      setUploadProgress(100)
      if ((data?.status ?? values.status) === 'draft') {
        toast.success('پیش‌نویس ذخیره شد. هنوز منتشر نشده است.')
        navigate(data?.id ? '/dashboard/resources/' + data.id + '/edit' : '/dashboard/resources', {
          replace: true, state: { managementQuery: '' },
        })
        return
      }
      toast.success('منبع جدید با موفقیت ثبت شد و در کاتالوگ نمایش داده می‌شود.')
      navigate('/resources', { replace: true })
    } catch (error) {
      const payload = error?.response?.data
      const { fieldErrors: serverFieldErrors, formError } = mapServerErrors(payload?.errors ?? payload)
      setFieldErrors(serverFieldErrors)
      focusAfterRender()

      if (!error?.response && error?.request) {
        setBanner({
          title: 'ارتباط با سرور برقرار نشد',
          description:
            'اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.',
        })
      } else {
        setBanner(formError || !Object.keys(serverFieldErrors).length ? {
          title: 'ثبت منبع انجام نشد',
          description: formError || 'لطفاً دوباره تلاش کنید.',
        } : null)
      }
    } finally {
      setIsLoading(false)
    }
  }

  /* ----------------------------------- استایل‌ها ----------------------------------- */
  const fieldClass = (name, extra = '') =>
    `glass-field placeholder:font-normal ${fieldErrors[name] ? 'glass-field-invalid' : ''} ${extra}`.trim()

  const draft = values.status === 'draft'

  return (
    <div className="mx-auto max-w-7xl px-3 pt-1 text-slate-900 dark:text-slate-100 sm:px-6 sm:pt-3 lg:px-8">
      <form ref={formRef} onSubmit={handleSubmit} noValidate data-testid="create-resource-form"
        className="rounded-3xl border border-stone-200/90 bg-white px-5 py-7 shadow-[0_8px_32px_-14px_rgba(47,39,28,0.15)] dark:border-white/10 dark:bg-[#232529] dark:shadow-none sm:p-8 lg:p-10 xl:p-12 dark:[&_.glass-field:not(.glass-field-invalid)]:bg-black/10">
        <header className="mb-8 flex flex-col gap-2 border-b border-stone-200 pb-7 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div>
            <h1 className="text-2xl font-black leading-relaxed text-slate-950 dark:text-white sm:text-3xl">ثبت منبع دیجیتال جدید</h1>
            <p className="mt-2 text-sm leading-7 text-slate-600 dark:text-slate-300">فیلدهای ستاره‌دار الزامی هستند.</p>
          </div>
          <div className="flex min-w-0 items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <UserRound size={18} aria-hidden="true" className="shrink-0" />
            <span className="shrink-0">ثبت‌کننده</span>
            <bdi className="truncate font-semibold text-slate-900 dark:text-white">{user?.first_name || user?.username || 'کتابدار'}</bdi>
          </div>
        </header>

        <fieldset disabled={isLoading} className="min-w-0 space-y-9 md:space-y-10">
          <section>
            <SectionHeading icon={BookOpen} title="اطلاعات اصلی" />
            <div className="mb-6 grid items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_32%] lg:gap-10 xl:gap-14">
              <div className="min-w-0 space-y-6">
                <div>
                  <Label htmlFor="title" required>
                    عنوان منبع
                  </Label>
                  <input
                    id="title"
                    name="title"
                    type="text"
                    value={values.title}
                    onChange={handleChange}
                    placeholder="مثال: مبانی مهندسی نرم‌افزار"
                    className={fieldClass('title')}
                    {...validation('title')}
                  />
                  <FieldError name="title" message={fieldErrors.title} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <Label htmlFor="category" required>
                      دسته‌بندی موضوعی
                    </Label>
                    <GlassSelect id="category" options={categories} value={values.category}
                      onSelect={value => setField('category', value)} className={fieldClass('category')}
                      {...validation('category')} placeholder="انتخاب دسته‌بندی" disabled={categoriesState !== 'ready'} />
                    <FieldError name="category" message={fieldErrors.category} />
                    {categoriesState === 'error' && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 mt-1.5 flex items-center gap-1 font-semibold">
                        <Info className="w-3.5 h-3.5 shrink-0" />
                        <span>دریافت دسته‌بندی‌ها ناموفق بود؛ اتصال سرور را بررسی کنید.</span>
                      </p>
                    )}
                    {categoriesState === 'ready' && categories.length === 0 && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 mt-1.5 flex items-center gap-1 font-semibold">
                        <Info className="w-3.5 h-3.5 shrink-0" />
                        <span>هیچ دسته‌بندی‌ای در سرور ثبت نشده است.</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="language" required>
                      زبان منبع
                    </Label>
                    <GlassSelect id="language" options={LANGUAGE_OPTIONS} value={values.language}
                      onSelect={value => setField('language', value)} className={fieldClass('language')}
                      {...validation('language')} placeholder="انتخاب زبان" />
                    <FieldError name="language" message={fieldErrors.language} />
                  </div>
                </div>

                <UploadField name="file" file={values.file} error={fieldErrors.file} onSelect={selectFile} disabled={isLoading} />
              </div>
              <UploadField name="cover_image" file={values.cover_image} error={fieldErrors.cover_image} onSelect={selectFile} disabled={isLoading} />
            </div>
            <div>
              <Label htmlFor="description">توضیحات / چکیده</Label>
              <textarea
                id="description"
                name="description"
                {...validation('description')}
                rows={5}
                value={values.description}
                onChange={handleChange}
                placeholder="خلاصه‌ای از محتوای منبع، موضوع و مخاطب آن…"
                className={fieldClass('description', 'resize-y !leading-8')}
              />
              <FieldError name="description" message={fieldErrors.description} />
            </div>
          </section>

          <section className="border-t border-stone-200 pt-8 dark:border-white/10">
            <SectionHeading icon={Building2} title="پدیدآورندگان و مشخصات نشر" />
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <Label htmlFor="authors">نویسنده / پدیدآورنده</Label>
                  <GlassSelect id="authors" options={authors} value={values.authors}
                    onSelect={value => setField('authors', value)} className={fieldClass('authors')}
                    {...validation('authors')} placeholder="افزودن نویسنده" multiple removeLabel="حذف نویسنده" disabled={authorStatus !== 'ready'} />
                  {authorStatus === 'error' && <p role="status">دریافت فهرست ممکن نشد؛ این فیلد اختیاری است.</p>}
                  <FieldError name="authors" message={fieldErrors.authors} />
                </div>

                <div>
                  <Label htmlFor="publisher">ناشر</Label>
                  <GlassSelect id="publisher" options={publishers} value={values.publisher}
                    onSelect={value => setField('publisher', value)} className={fieldClass('publisher')}
                    {...validation('publisher')} placeholder="انتخاب ناشر" clearLabel="بدون ناشر" disabled={publisherStatus !== 'ready'} />
                  {publisherStatus === 'error' && <p role="status">دریافت فهرست ممکن نشد؛ این فیلد اختیاری است.</p>}
                  <FieldError name="publisher" message={fieldErrors.publisher} />
                </div>
              </div>

              <BookMetadataFields wide values={values} errors={fieldErrors} setField={setField} />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                <div>
                  <Label htmlFor="publication_year">سال انتشار</Label>
                  <input
                    id="publication_year"
                    name="publication_year"
                    type="text"
                    inputMode="numeric"
                    value={toPersianDigits(values.publication_year)}
                    onChange={handleChange}
                    placeholder="مثال: ۱۴۰۲"
                    className={fieldClass('publication_year')}
                    {...validation('publication_year')}
                  />
                  <FieldError name="publication_year" message={fieldErrors.publication_year} />
                </div>

                <div>
                  <Label htmlFor="calendar_type">نوع تقویم</Label>
                  <GlassSelect id="calendar_type" options={CALENDAR_OPTIONS} value={values.calendar_type}
                    onSelect={value => setField('calendar_type', value)} className={fieldClass('calendar_type')}
                    {...validation('calendar_type')} placeholder="انتخاب تقویم" />
                  <FieldError name="calendar_type" message={fieldErrors.calendar_type} />
                </div>

                <div>
                  <Label htmlFor="isbn">شابک (ISBN)</Label>
                  <input
                    id="isbn"
                    name="isbn"
                    {...validation('isbn')}
                    type="text"
                    dir="ltr"
                    value={toPersianDigits(values.isbn)}
                    onChange={handleChange}
                    placeholder="اختیاری"
                    className={fieldClass('isbn', 'text-left font-mono placeholder:font-sans placeholder:text-right')}
                  />
                  <FieldError name="isbn" message={fieldErrors.isbn} />
                </div>
              </div>
            </div>
          </section>

          <section className="border-t border-stone-200 pt-8 dark:border-white/10">
            <SectionHeading icon={ShieldCheck} title="دسترسی و انتشار" />
            <ResourceGroups values={values} errors={fieldErrors} setField={setField} />
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <Label htmlFor="access_policy" required>
                    سیاست دسترسی
                  </Label>
                  <GlassSelect id="access_policy" options={ACCESS_POLICY_OPTIONS} value={values.access_policy}
                    onSelect={value => setField('access_policy', value)} className={fieldClass('access_policy')}
                    {...validation('access_policy')} placeholder="انتخاب سیاست دسترسی" />
                  <FieldError name="access_policy" message={fieldErrors.access_policy} />
                </div>

                <div>
                  <Label htmlFor="status">وضعیت انتشار</Label>
                  <GlassSelect id="status" options={STATUS_OPTIONS} value={values.status}
                    onSelect={value => setField('status', value)} className={fieldClass('status')}
                    {...validation('status')} placeholder="انتخاب وضعیت" />
                  <FieldError name="status" message={fieldErrors.status} />
                </div>
              </div>
            </div>
          </section>
        </fieldset>

        {banner && (
          <div data-testid="form-banner" role="alert" className="mt-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm leading-7 text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertCircle size={20} aria-hidden="true" className="mt-1 shrink-0" />
            <div className="min-w-0 break-words">
              <p className="font-bold">{banner.title}</p>
              <p>{banner.description}</p>
            </div>
          </div>
        )}
        {isLoading && uploadProgress > 0 && (
          <div className="mt-4" role="progressbar" aria-label="بارگذاری فایل" aria-valuenow={uploadProgress}>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <LoadingDots inline />
                {uploadProgress >= 99 ? 'در حال اعتبارسنجی و محاسبه اثرانگشت در سرور…' : 'در حال بارگذاری فایل…'}
              </span>
              <span dir="ltr">{toPersianDigits(uploadProgress)}٪</span>
            </div>
            <div className="h-2 mt-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-700 dark:bg-cyan-300 transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <footer className="mt-9 flex flex-col gap-5 border-t border-stone-200 pt-7 dark:border-white/10 md:flex-row md:items-center md:justify-between">
          <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">
            {draft ? 'پیش‌نویس تا زمان انتشار در کاتالوگ نمایش داده نمی‌شود.' : 'پس از بررسی نوع فایل و تکراری نبودن آن، منبع در کاتالوگ منتشر می‌شود.'}
          </p>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row-reverse">
            <button type="submit" disabled={isLoading} className="glass-btn-primary min-h-12 sm:min-w-44">
              {isLoading ? <><LoadingDots inline />در حال پردازش…</> : draft
                ? <><Save size={18} aria-hidden="true" />ذخیره پیش‌نویس</>
                : <><Send size={18} aria-hidden="true" />ثبت منبع</>}
            </button>
            <button type="button" onClick={() => setConfirmReset(true)} disabled={isLoading} className="glass-btn-secondary min-h-12">
              <RotateCcw size={17} aria-hidden="true" />پاک‌کردن فرم
            </button>
          </div>
        </footer>
      </form>
      {confirmReset && (
        <ConfirmDialog title="پاک‌کردن فرم" action="تأیید پاک‌کردن" onCancel={() => setConfirmReset(false)} onConfirm={handleReset}>
          همهٔ اطلاعات واردشده، فایل اصلی و تصویر جلد از این فرم پاک می‌شوند. ادامه می‌دهید؟
        </ConfirmDialog>
      )}
    </div>
  )
}

export default CreateResource
