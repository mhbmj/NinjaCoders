import SectionHeading from '../components/ResourceSectionHeading'
import { BookOpen, Building2, FileText, ShieldCheck } from 'lucide-react'
import ResourceGroups from '../components/ResourceGroups'
import ResourceFilePicker from '../components/ResourceFilePicker'
import GlassSelect from '../components/GlassSelect'
import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import axiosClient from '../api/axiosClient'
import useLookupOptions from '../hooks/useLookupOptions'
import BookMetadataFields from '../components/BookMetadataFields'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'
import {
  ACCESS_POLICY_OPTIONS, LANGUAGE_OPTIONS, mapServerErrors,
  validateCoverImage, validateDocumentFile, validatePageCount,
} from '../utils/resourceValidation'

const secondary = 'glass-btn-secondary'
const primary = 'glass-btn-primary'
const calendars = [{ value: 'jalali', label: 'شمسی' }, { value: 'gregorian', label: 'میلادی' }]

function initialValues(resource) {
  return {
    tags: (resource.tags ?? []).map(String),
    collections: (resource.collections ?? []).map(String),
    title: resource.title ?? '',
    description: resource.description ?? '',
    publication_year: toPersianDigits(resource.publication_year ?? ''),
    calendar_type: resource.calendar_type ?? '',
    access_policy: resource.access_policy ?? '',
    isbn: toPersianDigits(resource.isbn ?? ''),
    language: resource.language ?? '',
    original_language: resource.original_language ?? '',
    page_count: String(resource.page_count ?? ''),
    translators: (resource.translators ?? []).map(person => String(person.id ?? person)),
    category: String(resource.category?.id ?? resource.category ?? ''),
    publisher: String(resource.publisher?.id ?? resource.publisher ?? ''),
    authors: (resource.authors ?? []).map(author => String(author.id ?? author)),
  }
}

function changesSince(original, values) {
  const changes = {}
  for (const [key, value] of Object.entries(values)) {
    if (JSON.stringify(value) === JSON.stringify(original[key])) continue
    if (['authors', 'translators', 'tags', 'collections'].includes(key)) changes[key] = value.map(Number)
    else if (['page_count', 'publication_year', 'category', 'publisher'].includes(key)) changes[key] = value ? Number(toAsciiDigits(value)) : null
    else if (key === 'isbn') changes[key] = toAsciiDigits(value) || null
    else changes[key] = value.trim() || null
  }
  return changes
}

function saveResource(id, payload, files) {
  const send = id ? axiosClient.patch : axiosClient.post
  const path = id ? '/resources/' + id + '/' : '/resources/drafts/'
  if (!files.file && !files.cover_image) return send(path, payload)
  const body = new FormData()
  for (const [key, value] of Object.entries(payload)) {
    if (Array.isArray(value)) {
      if (!value.length) body.append(key, '')
      value.forEach(item => body.append(key, item))
    } else body.append(key, value ?? '')
  }
  if (files.file) body.append('file_path', files.file)
  if (files.cover_image) body.append('cover_image', files.cover_image)
  return send(path, body, { headers: { 'Content-Type': 'multipart/form-data' } })
}

const publishMessages = {
  title: 'عنوان منبع را وارد کنید.',
  category: 'دسته‌بندی را انتخاب کنید.',
  language: 'زبان منبع را انتخاب کنید.',
  access_policy: 'سیاست دسترسی را انتخاب کنید.',
  file: 'فایل اصلی در دسترس نیست. آن را دوباره بارگذاری کنید.',
}

function resourceErrors(data) {
  const fields = data?.errors ?? data
  const { fieldErrors, formError } = mapServerErrors(fields)
  const localized = {}
  for (const [key, message] of Object.entries(fieldErrors)) {
    if (key === 'status') continue
    const hint = data?.code === 'resource_validation_failed' && publishMessages[key]
    localized[key] = /[آ-ی]/.test(message) ? message : hint || 'مقدار این فیلد معتبر نیست.'
  }
  if (!localized.file && (fields?.file_type || fields?.file_size || fields?.file_hash)) {
    localized.file = 'مشخصات فایل ناقص است. فایل اصلی را دوباره بارگذاری کنید.'
  }
  return { localized, formError }
}

function EditForm({ resource, detailPath, detailState, reload }) {
  const navigate = useNavigate()
  const [original] = useState(() => initialValues(resource))
  const [values, setValues] = useState(original)
  const [files, setFiles] = useState({})
  const [meta, setMeta] = useState(resource)
  const [errors, setErrors] = useState({})
  const [feedback, setFeedback] = useState({})
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const form = useRef(null)
  const focusInvalid = useRef(false)
  useEffect(() => {
    if (!busy && focusInvalid.current) {
      focusInvalid.current = false
      form.current?.querySelector('[aria-invalid="true"]:not(:disabled)')?.focus()
    }
  }, [busy, errors])

  function showErrors(next) {
    focusInvalid.current = true
    setErrors(next)
  }

  const [categories, categoryStatus] = useLookupOptions('/categories/')
  const [publishers, publisherStatus] = useLookupOptions('/publishers/')
  const [authors, authorStatus] = useLookupOptions('/authors/?is_author=true')
  const authorOptions = new Map((resource.authors ?? []).map(author => [author.id, author.name]))
  authors.forEach(author => authorOptions.set(author.id, author.name))
  const creating = !resource.id
  const draft = meta.status === 'draft'
  const changes = changesSince(original, values)
  const dirty = Boolean(Object.keys(changes).length || files.file || files.cover_image)
  const unsupported = !creating && !Number.isInteger(meta.version)
  const locked = unsupported || meta.status === 'archived' || feedback.conflict

  function clearFieldError(name) {
    setErrors(current => current[name] ? { ...current, [name]: '' } : current)
  }

  function setField(name, value) {
    setValues(current => ({ ...current, [name]: value }))
    clearFieldError(name)
    if (!feedback.conflict) setFeedback({})
  }

  function selectFile(name, file) {
    const validate = name === 'file' ? validateDocumentFile : validateCoverImage
    setFiles(current => ({ ...current, [name]: file }))
    setErrors(current => ({ ...current, [name]: file ? validate(file) : '' }))
    if (!feedback.conflict) setFeedback({})
  }

  async function submit(publish) {
    if (lock.current || locked || (publish && (dirty || !draft || creating))) return
    const invalid = {}
    const pageError = validatePageCount(values.page_count)
    if (pageError) invalid.page_count = pageError
    if (values.publication_year) {
      if (!/^[1-9]\d{3}$/.test(toAsciiDigits(values.publication_year))) invalid.publication_year = 'سال را چهاررقمی وارد کنید.'
      if (!values.calendar_type) invalid.calendar_type = 'نوع تقویم را انتخاب کنید.'
    }
    if (files.file) invalid.file = validateDocumentFile(files.file)
    if (files.cover_image) invalid.cover_image = validateCoverImage(files.cover_image)
    if (publish || meta.status === 'published') {
      if (values.access_policy === 'inherit' && !values.collections.length) {
        invalid.collections = 'برای ارث‌بری دسترسی، حداقل یک مجموعه انتخاب کنید.'
      }
      if (!values.title.trim()) invalid.title = 'عنوان منبع الزامی است.'
      if (!values.category) invalid.category = 'دسته‌بندی را انتخاب کنید.'
      if (!values.language) invalid.language = 'زبان را انتخاب کنید.'
      if (!values.access_policy) invalid.access_policy = 'سیاست دسترسی را انتخاب کنید.'
      if (!files.file && !(meta.has_file ?? (meta.file_type || meta.file_path))) invalid.file = 'فایل اصلی را انتخاب کنید.'
    }
    setFeedback({})
    if (Object.values(invalid).some(Boolean)) return showErrors(invalid)
    setErrors({})
    lock.current = true
    setBusy(true)
    try {
      if (publish) {
        const { data } = await axiosClient.post('/resources/' + resource.id + '/publish/', { version: meta.version })
        if (data?.status !== 'published') throw new Error('Unexpected publication response')
        setMeta({ ...meta, status: 'published', version: data.version })
        setFeedback({ success: 'منبع منتشر شد.' })
      } else {
        const payload = creating ? changes : { ...changes, version: meta.version }
        const { data } = await saveResource(resource.id, payload, files)
        if (creating) {
          if (!data?.id || data.status !== 'draft') throw new Error('Unexpected draft response')
          navigate('/dashboard/resources/' + data.id + '/edit', { replace: true, state: { managementQuery: '' } })
          return
        }
        navigate(detailPath, { replace: true, state: detailState })
      }
    } catch (error) {
      const { data, status } = error.response ?? {}
      if (status === 409) {
        setFeedback({ conflict: true, error: 'نسخهٔ منبع تغییر کرده است. با دریافت نسخهٔ جدید، تغییرات ذخیره‌نشده کنار گذاشته می‌شوند.' })
      } else {
        const { localized, formError } = resourceErrors(data)
        if (Object.keys(localized).length) return showErrors(localized)
        if (creating && [404, 405].includes(status)) {
          setFeedback({ error: 'سرویس ذخیره پیش‌نویس در دسترس نیست. اطلاعات فرم حفظ شده است.' })
          return
        }
        const fallback = status === 403 ? 'اجازهٔ این عملیات را ندارید.' :
          [404, 405].includes(status) ? 'منبع یا سرویس در دسترس نیست.' : 'درخواست انجام نشد. دوباره تلاش کنید.'
        setFeedback({ error: /[آ-ی]/.test(formError) ? formError : fallback })
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function field(name, label, options = {}) {
    const { choices, status, multiple, multiline, numeric } = options
    const props = {
      id: 'resource-' + name, name, onChange: event => setField(name, event.target.value),
      className: 'glass-field mt-2 ' + (errors[name] ? 'glass-field-invalid' : ''),
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? name + '-error' : undefined,
    }
    const value = values[name]
    return (
      <div className="min-w-0">
        <label htmlFor={props.id} className="text-sm font-semibold">{label}</label>
        {choices ? (
          <GlassSelect {...props} options={choices} value={value} multiple={multiple} removeLabel="حذف نویسنده"
            placeholder={'انتخاب ' + label} clearLabel={multiple ? undefined : 'انتخاب ' + label}
            onSelect={next => setField(name, next)} disabled={Boolean(status && status !== 'ready')} />
        ) : multiline ? (
          <textarea {...props} rows={4} value={value} />
        ) : (
          <input {...props} value={value} dir={numeric ? 'ltr' : 'auto'} inputMode={numeric ? 'numeric' : undefined} />
        )}
        {status === 'error' && <p role="status">فهرست {label} دریافت نشد.</p>}
        {errors[name] && <p id={name + '-error'} role="alert" className="mt-1 text-sm text-rose-700 dark:text-rose-300">{errors[name]}</p>}
      </div>
    )
  }

  return (
    <form ref={form} onSubmit={event => { event.preventDefault(); if (dirty) submit(false) }}>
      <fieldset disabled={busy || meta.status === 'archived'} className="min-w-0 space-y-5">
        <section className="space-y-5">
          <SectionHeading icon={BookOpen} title="اطلاعات اصلی" />
          {field('title', 'عنوان')}
          <div className="grid gap-5 sm:grid-cols-2">
            {field('category', 'دسته‌بندی', { choices: categories, status: categoryStatus })}
            {field('language', 'زبان', { choices: LANGUAGE_OPTIONS })}
          </div>
          {field('description', 'توضیحات', { multiline: true })}
        </section>
        <section className="space-y-5 border-t border-slate-200 pt-5 dark:border-white/10">
          <SectionHeading icon={Building2} title="پدیدآورندگان و مشخصات نشر" />
          <div className="grid gap-5 sm:grid-cols-2">
            {field('authors', 'نویسندگان', { choices: Array.from(authorOptions, ([id, name]) => ({ id, name })), multiple: true, status: authorStatus })}
            {field('publisher', 'ناشر', { choices: publishers, status: publisherStatus })}
          </div>
          <BookMetadataFields values={values} errors={errors} setField={setField} existing={resource.translators ?? []} />
          <div className="grid gap-5 sm:grid-cols-3">
            {field('publication_year', 'سال انتشار', { numeric: true })}
            {field('calendar_type', 'نوع تقویم', { choices: calendars })}
            {field('isbn', 'شابک', { numeric: true })}
          </div>
        </section>
        <section className="border-t border-slate-200 pt-5 dark:border-white/10">
          <SectionHeading icon={ShieldCheck} title="دسترسی و انتشار" />
          <ResourceGroups values={values} errors={errors} setField={setField} />
          {field('access_policy', 'سیاست دسترسی', { choices: ACCESS_POLICY_OPTIONS })}
        </section>
        <section className="min-w-0 border-t border-slate-200 pt-5 dark:border-white/10">
          <SectionHeading icon={FileText} title="فایل و جلد" />
          <div className="grid gap-4 sm:grid-cols-2">
            {['file', 'cover_image'].map(name => (
              <ResourceFilePicker key={name} name={name} file={files[name]} error={errors[name]}
                onSelect={file => selectFile(name, file)} />
            ))}
          </div>
          {!creating && <p className="mt-3 text-sm">اگر فایل جدیدی انتخاب نکنید، فایل و جلد فعلی حفظ می‌شوند.</p>}
        </section>
        {creating && <p className="text-sm">می‌توانید پیش‌نویس ناقص را ذخیره و بعداً تکمیل کنید.</p>}
        {meta.status === 'archived' ? <p>منبع بایگانی شده است.</p> :
          unsupported ? <p>برای ویرایش، دریافت نسخهٔ منبع از سرور لازم است.</p> :
          draft && dirty && !creating && <p className="text-sm">پیش از انتشار، تغییرات را ذخیره کنید.</p>}
        {feedback.success && <p role="status" className="text-emerald-700 dark:text-emerald-300">{feedback.success}</p>}
        {feedback.error && <p role="alert" className="text-rose-700 dark:text-rose-300">{feedback.error}</p>}
        <div className="flex flex-wrap gap-3">
          {feedback.conflict && <button type="button" className={secondary} onClick={reload}>دریافت نسخهٔ جدید</button>}
          <button type="submit" disabled={locked || !dirty} className={primary}>
            {busy && dirty && <LoadingDots inline />} {draft ? 'ذخیره پیش‌نویس' : 'ذخیره تغییرات'}
          </button>
          {draft && !creating && <button type="button" className={secondary + ' border border-current disabled:opacity-50'} disabled={locked || dirty} onClick={() => submit(true)}>{busy && !dirty && <LoadingDots inline />} انتشار منبع</button>}
          {!busy && <Link to={detailPath} state={detailState} className={secondary}>انصراف</Link>}
        </div>
      </fieldset>
    </form>
  )
}

function ResourceEditor({ id, detailState }) {
  const [resource, setResource] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  function reload() {
    setResource(null)
    setError('')
    setAttempt(current => current + 1)
  }
  const detailPath = `/resources/${id}`

  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get(`/resources/${id}/`, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResource(data)
    }).catch(error => {
      if (controller.signal.aborted) return
      setError(error.response?.status === 404 ? 'منبع پیدا نشد.' : 'دریافت اطلاعات منبع ممکن نشد.')
    })
    return () => controller.abort()
  }, [id, attempt])

  return (
    <div dir="rtl" className="mx-auto max-w-3xl px-3 sm:px-6">
      <section className="glass-card p-5 text-slate-900 dark:text-slate-100 sm:p-8">
        <Link to={detailPath} state={detailState} className={secondary}>بازگشت به جزئیات</Link>
        <h1 className="mb-6 mt-2 text-2xl font-bold">ویرایش منبع</h1>
        {error ? (
          <div>
            <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>
            <button type="button" className={secondary} onClick={() => {
              setError('')
              setAttempt(current => current + 1)
            }}>تلاش دوباره</button>
          </div>
        ) : resource ? (
          <EditForm reload={reload} resource={resource} detailPath={detailPath} detailState={detailState} />
        ) : (
          <LoadingDots label="در حال دریافت اطلاعات منبع…" />
        )}
      </section>
    </div>
  )
}

export default function EditResource() {
  const { id } = useParams()
  const { state } = useLocation()
  if (!id) return (
    <section className="glass-card mx-auto max-w-3xl p-5 sm:p-8">
      <h1 className="mb-6 text-2xl font-bold">پیش‌نویس جدید</h1>
      <EditForm resource={{ status: 'draft' }} detailPath="/dashboard" />
    </section>
  )
  return <ResourceEditor key={id} id={id} detailState={state} />
}
