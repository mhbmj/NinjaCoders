import useFormFocus from '../hooks/useFormFocus'
import SectionHeading from '../components/ResourceSectionHeading'
import ActionIcon from '../components/ActionIcon'
import ConfirmDialog from '../components/ConfirmDialog'
import ResourceGroups from '../components/ResourceGroups'
import GlassSelect from '../components/GlassSelect'
import LoadingDots from '../components/LoadingDots'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  AlertCircle,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  FileText,
  Globe,
  Hash,
  Image as ImageIcon,
  Info,
  Layers,
  RotateCcw,
  Send,
  ShieldCheck,
  Upload,
  User,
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
  <label htmlFor={htmlFor} className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
    {children} {required && <span className="text-blue-600 dark:text-cyan-400">*</span>}
  </label>
)

const CreateResource = () => {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [values, setValues] = useState(INITIAL_VALUES)
  const [fieldErrors, setFieldErrors] = useState({})
  const [banner, setBanner] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [confirmReset, setConfirmReset] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [categories, setCategories] = useState([])
  const [categoriesState, setCategoriesState] = useState('loading')
  const [authors, authorStatus] = useLookupOptions('/authors/?is_author=true')
  const [publishers, publisherStatus] = useLookupOptions('/publishers/')
  const [coverPreview, setCoverPreview] = useState(null)

  const [formRef, focusAfterRender] = useFormFocus()
  const validation = name => ({
    'aria-invalid': Boolean(fieldErrors[name]),
    'aria-describedby': fieldErrors[name] ? name + '-error' : undefined,
  })
  const fileInputRef = useRef(null)
  const coverInputRef = useRef(null)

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
      } catch (error) {
        if (!isActive) return
        setCategoriesState('error')
      }
    }

    fetchCategories()
    return () => {
      isActive = false
    }
  }, [])

  /* -------------------------------- پیش‌نمایش جلد -------------------------------- */
  useEffect(() => {
    if (!values.cover_image) {
      setCoverPreview(null)
      return undefined
    }
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setCoverPreview(null)
      return undefined
    }
    const objectUrl = URL.createObjectURL(values.cover_image)
    setCoverPreview(objectUrl)
    return () => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl)
    }
  }, [values.cover_image])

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

  const acceptResourceFile = (file) => {
    if (!file) return
    setValues((prev) => ({ ...prev, file }))
    setFieldErrors((prev) => {
      const next = { ...prev }
      next.file = validateDocumentFile(file)
      return next
    })
  }

  const handleFileChange = (event) => {
    acceptResourceFile(event.target.files?.[0])
  }

  const handleCoverChange = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setField('cover_image', file)
  }

  const removeFile = () => {
    setField('file', null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
      fileInputRef.current.focus()
    }
  }

  const removeCover = () => {
    setField('cover_image', null)
    if (coverInputRef.current) {
      coverInputRef.current.value = ''
      coverInputRef.current.focus()
    }
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer?.files?.[0]
    if (dropped) acceptResourceFile(dropped)
  }

  const handleReset = () => {
    setConfirmReset(false)
    setValues(INITIAL_VALUES)
    setFieldErrors({})
    setBanner(null)
    setUploadProgress(0)
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (coverInputRef.current) coverInputRef.current.value = ''
    toast.success('فرم پاک شد.')
  }

  /* ------------------------------------ ارسال ------------------------------------ */
  const handleSubmit = async (event) => {
    event.preventDefault()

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
      const status = error?.response?.status
      const payload = error?.response?.data
      const { fieldErrors: serverFieldErrors, formError } = mapServerErrors(payload?.errors ?? payload)
      setFieldErrors(serverFieldErrors)
      focusAfterRender()

      if (!error?.response && error?.request) {
        setBanner({
          type: 'network',
          title: 'ارتباط با سرور برقرار نشد',
          description:
            'اتصال اینترنت را بررسی کنید و دوباره روی «ثبت منبع» بزنید.',
        })
      } else {
        setBanner(formError || !Object.keys(serverFieldErrors).length ? {
          type: status === 403 ? 'forbidden' : 'error',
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

  const bannerTone = useMemo(() => {
    if (!banner) return ''
    if (banner.type === 'duplicate' || banner.type === 'size' || banner.type === 'type') {
      return 'bg-amber-50/90 dark:bg-amber-500/10 border-amber-300/80 dark:border-amber-400/30 text-amber-900 dark:text-amber-200'
    }
    if (banner.type === 'forbidden' || banner.type === 'network') {
      return 'bg-rose-50/90 dark:bg-rose-500/10 border-rose-300/80 dark:border-rose-400/30 text-rose-900 dark:text-rose-200'
    }
    return 'bg-rose-50/90 dark:bg-rose-500/10 border-rose-300/80 dark:border-rose-400/30 text-rose-900 dark:text-rose-200'
  }, [banner])

  const isSubmitDisabled = isLoading

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
      {/* هدر صفحه */}
      <div className="glass-card glass-rim relative overflow-hidden p-6 sm:p-8 mb-8">
        <div className="absolute top-0 right-0 w-72 h-72 bg-blue-500/10 dark:bg-blue-500/20 rounded-full blur-[80px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-cyan-400/10 dark:bg-cyan-500/15 rounded-full blur-[80px] pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full bg-blue-50 dark:bg-white/10 text-blue-700 dark:text-cyan-300 border border-blue-200/80 dark:border-white/15 mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              ویژه کتابدار و مدیر کل
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              ثبت منبع دیجیتال جدید
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 font-medium leading-relaxed max-w-xl">
              فایل اصلی (PDF یا EPUB) را همراه با تصویر جلد و مشخصات توصیفی ثبت کنید. اعتبارسنجی
              پسوند، نوع واقعی فایل، سقف حجم و کشف فایل تکراری با اثرانگشت SHA-256 در سرور انجام
              می‌شود.
            </p>
          </div>

          <div className="shrink-0 text-xs text-slate-600 dark:text-slate-300 font-semibold bg-white/70 dark:bg-white/5 border border-slate-200/90 dark:border-white/10 rounded-2xl px-4 py-3 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
              <span>ثبت‌کننده: {user?.first_name || user?.username || 'کتابدار'}</span>
            </div>
            <div className="flex items-center gap-2 mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <Hash className="w-3.5 h-3.5" />
              <span>شناسه اثرانگشت خودکار در سرور</span>
            </div>
          </div>
        </div>
      </div>

      {/* بنر خطای سرور */}
      {banner && (
        <div
          data-testid="form-banner" role="alert"
          className={`mb-6 rounded-2xl border p-4 backdrop-blur-md flex items-start gap-3 ${bannerTone}`}
        >
          {banner.type === 'duplicate' ? (
            <Hash className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div className="text-sm">
            <p className="font-black">{banner.title}</p>
            <p className="mt-1 font-medium leading-relaxed opacity-90">{banner.description}</p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        ref={formRef}
        data-testid="create-resource-form"
        className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start"
        noValidate
      >
        {/* ستون اصلی: متادیتا */}
        <div className="lg:col-span-2 space-y-6">
          <section className="glass-card p-4 sm:p-7">
            <SectionHeading
              icon={BookOpen}
              title="اطلاعات اصلی"
              hint="فیلدهای ستاره‌دار الزامی هستند."
            />

            <div className="space-y-5">
              <div>
                <Label htmlFor="title" required>
                  عنوان منبع
                </Label>
                <div className="relative">
                  <input
                    id="title"
                    name="title"
                    type="text"
                    value={values.title}
                    onChange={handleChange}
                    placeholder="مثال: مبانی مهندسی نرم‌افزار"
                    className={fieldClass('title', 'pr-11')}
                    {...validation('title')}
                  />
                  <BookOpen className="pointer-events-none w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                </div>
                <FieldError name="title" message={fieldErrors.title} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <Label htmlFor="category" required>
                    دسته‌بندی موضوعی
                  </Label>
                  <div className="relative">
                    <GlassSelect id="category" options={categories} value={values.category}
                      onSelect={value => setField('category', value)} className={fieldClass('category', 'pr-11')}
                      {...validation('category')} placeholder="انتخاب دسته‌بندی" disabled={categoriesState !== 'ready'} />
                    <Layers className="pointer-events-none w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                  </div>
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
                  <div className="relative">
                    <GlassSelect id="language" options={LANGUAGE_OPTIONS} value={values.language}
                      onSelect={value => setField('language', value)} className={fieldClass('language', 'pr-11')}
                      {...validation('language')} placeholder="انتخاب زبان" />
                    <Globe className="pointer-events-none w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                  </div>
                  <FieldError name="language" message={fieldErrors.language} />
                </div>
              </div>

              <div>
                <Label htmlFor="description">توضیحات / چکیده</Label>
                <textarea
                  id="description"
                  name="description"
                  {...validation('description')}
                  rows={4}
                  value={values.description}
                  onChange={handleChange}
                  placeholder="خلاصه‌ای از محتوای منبع، موضوع و مخاطب آن…"
                  className={fieldClass('description', 'resize-y leading-relaxed')}
                />
                <FieldError name="description" message={fieldErrors.description} />
              </div>

            </div>
          </section>

          <section className="glass-card p-4 sm:p-7">
            <SectionHeading icon={Building2} title="پدیدآورندگان و مشخصات نشر" />
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <Label htmlFor="authors">نویسنده / پدیدآورنده</Label>
                  <div className="relative">
                    <GlassSelect id="authors" options={authors} value={values.authors}
                      onSelect={value => setField('authors', value)} className={fieldClass('authors', 'pr-11')}
                      {...validation('authors')} placeholder="افزودن نویسنده" multiple removeLabel="حذف نویسنده" disabled={authorStatus !== 'ready'} />
                    <User className="pointer-events-none w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                  </div>
                  {authorStatus === 'error' && <p role="status">دریافت فهرست ممکن نشد؛ این فیلد اختیاری است.</p>}
                  <FieldError name="authors" message={fieldErrors.authors} />
                </div>

                <div>
                  <Label htmlFor="publisher">ناشر</Label>
                  <div className="relative">
                    <GlassSelect id="publisher" options={publishers} value={values.publisher}
                      onSelect={value => setField('publisher', value)} className={fieldClass('publisher', 'pr-11')}
                      {...validation('publisher')} placeholder="انتخاب ناشر" clearLabel="بدون ناشر" disabled={publisherStatus !== 'ready'} />
                    <Building2 className="pointer-events-none w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                  </div>
                  {publisherStatus === 'error' && <p role="status">دریافت فهرست ممکن نشد؛ این فیلد اختیاری است.</p>}
                  <FieldError name="publisher" message={fieldErrors.publisher} />
                </div>
              </div>

              <BookMetadataFields values={values} errors={fieldErrors} setField={setField} />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div>
                  <Label htmlFor="publication_year">سال انتشار</Label>
                  <div className="relative">
                    <input
                      id="publication_year"
                      name="publication_year"
                      type="text"
                      inputMode="numeric"
                      value={toPersianDigits(values.publication_year)}
                      onChange={handleChange}
                      placeholder="مثال: ۱۴۰۲"
                      className={fieldClass('publication_year', 'pr-11')}
                      {...validation('publication_year')}
                    />
                    <Calendar className="pointer-events-none w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                  </div>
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

          <section className="glass-card p-4 sm:p-7">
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

          {/* فایل اصلی */}
          <section className="glass-card p-4 sm:p-7">
            <SectionHeading
              icon={FileText}
              title="فایل اصلی منبع"
            />

            <input
              ref={fileInputRef}
              id="file"
              name="file"
              aria-label="انتخاب فایل اصلی منبع"
              type={'file'}
              accept=".pdf,.epub,application/pdf,application/epub+zip"
              onChange={handleFileChange}
              className="sr-only"
              {...validation('file')}
              data-testid="resource-file-input"
            />

            {values.file ? (
              <div className={`file-focus rounded-2xl border bg-white/70 p-4 backdrop-blur-md dark:bg-white/5 ${
                fieldErrors.file ? 'border-rose-500 dark:border-rose-400' : 'border-slate-200 dark:border-white/10'
              }`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate" dir="auto">
                        {values.file.name}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-medium">
                        {formatFileSize(values.file.size)} •{' '}
                        <span className="uppercase font-mono">
                          {values.file.name.split('.').pop()}
                        </span>
                      </p>
                    </div>
                  </div>
                  <ActionIcon action="delete" label="حذف فایل" onClick={removeFile} disabled={isLoading} />
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                  <Hash className="w-3.5 h-3.5" />
                  <span>اثرانگشت SHA-256 محتوا هنگام ثبت در سرور محاسبه و با منابع موجود مقایسه می‌شود.</span>
                </div>
              </div>
            ) : (
              <div
                className={`file-focus glass-dropzone p-8 text-center ${
                  isDragging ? 'glass-dropzone-active' : ''
                } ${fieldErrors.file ? 'border-rose-400 dark:border-rose-400' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <label htmlFor="file" className="flex flex-col items-center gap-3 cursor-pointer">
                  <div className="w-14 h-14 rounded-2xl bg-white/80 dark:bg-white/10 border border-slate-200 dark:border-white/15 flex items-center justify-center text-blue-600 dark:text-cyan-300 shadow-sm">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      فایل را اینجا رها کنید یا برای انتخاب کلیک کنید
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 font-medium">
                      PDF یا EPUB — سقف ۵۰ مگابایت
                    </p>
                  </div>
                </label>
              </div>
            )}
            <FieldError name="file" message={fieldErrors.file} />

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
                    className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* ستون کنار: جلد، قوانین، ارسال */}
        <div className="space-y-6 lg:sticky lg:top-6">
          <section className="glass-card glass-rim p-6">
            <SectionHeading icon={ImageIcon} title="تصویر جلد" hint="اختیاری — JPG/PNG/WebP تا ۵ مگابایت" />

            <input
              ref={coverInputRef}
              id="cover_image"
              name="cover_image"
              {...validation('cover_image')}
              aria-label="انتخاب تصویر جلد"
              type={'file'}
              accept="image/png,image/jpeg,image/webp"
              onChange={handleCoverChange}
              className="sr-only"
              data-testid="cover-input"
            />

            <div className="file-focus rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/5 overflow-hidden">
              {coverPreview ? (
                <img src={coverPreview} alt="پیش‌نمایش جلد" className="w-full h-56 bg-white object-contain" />
              ) : (
                <label
                  htmlFor="cover_image"
                  className="h-56 flex flex-col items-center justify-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300"
                >
                  <ImageIcon className="w-10 h-10" />
                  <span className="text-xs font-semibold">بدون تصویر جلد</span>
                </label>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2">
              <label
                htmlFor="cover_image"
                className="flex-1 text-center px-3 py-2 rounded-xl text-xs font-bold cursor-pointer bg-white dark:bg-white/10 border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/15 transition-colors"
              >
                {values.cover_image ? 'تغییر تصویر جلد' : 'انتخاب تصویر جلد'}
              </label>
              {values.cover_image && (
                <ActionIcon action="delete" label="حذف تصویر جلد" onClick={removeCover} disabled={isLoading} />
              )}
            </div>
            <FieldError name="cover_image" message={fieldErrors.cover_image} />
          </section>

          <section className="glass-card p-6">
            <SectionHeading icon={ShieldCheck} title="قوانین بارگذاری" />
            <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
              {[
                'فقط پسوندهای PDF و EPUB پذیرفته می‌شوند.',
                'نوع واقعی فایل در سرور بررسی می‌شود.',
                `سقف حجم فایل ${formatFileSize(MAX_RESOURCE_FILE_BYTES)} است.`,
                'فایل تکراری با اثرانگشت SHA-256 شناسایی و رد می‌شود.',
                'نام فایل روی سرور با شناسهٔ تصادفی ذخیره می‌شود.',
              ].map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="glass-card p-6">
            <button
              type="submit"
              disabled={isSubmitDisabled}
              className="w-full py-3.5 rounded-xl glass-btn-primary flex items-center justify-center gap-2 text-sm font-bold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <><LoadingDots inline /><span className="sr-only">در حال پردازش…</span></>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>ثبت منبع</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              disabled={isLoading}
              className="w-full mt-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer bg-white dark:bg-white/5 border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>پاک‌کردن فرم</span>
            </button>

            {!values.file && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-3 text-center font-medium">
                برای ثبت منبع، فایل اصلی را انتخاب کنید.
              </p>
            )}
          </section>
        </div>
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
