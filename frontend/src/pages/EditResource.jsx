import SectionHeading from '../components/ResourceSectionHeading'
import { ArrowRight, Building2, Save, Send, ShieldCheck } from 'lucide-react'
import ResourceGroups from '../components/ResourceGroups'
import SimilarResourceDialog from '../components/SimilarResourceDialog'
import ResourceForm, { ResourceBasics } from '../components/ResourceForm'
import GlassSelect from '../components/GlassSelect'
import LoadingDots from '../components/LoadingDots'
import FeedbackPanel from '../components/FeedbackPanel'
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
  const [similar, setSimilar] = useState(null)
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
  const unsupported = !creating && (!Number.isInteger(meta.version) || meta.version < 1)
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

  async function submit(publish, confirmed = false) {
    setSimilar(null)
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
        const payload = {
          ...changes,
          ...(!creating && { version: meta.version }),
          ...(confirmed && { confirm_similar: true }),
        }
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
      if (status === 409 && data?.code === 'similar_resource') {
        setSimilar(data.matches)
      } else if (status === 409 || data?.code === 'invalid_version') {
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
      className: 'glass-field mt-2 placeholder:font-normal placeholder:text-right ' + (multiline ? 'resize-y !leading-8 ' : '') +
        (errors[name] ? 'glass-field-invalid' : ''),
      'aria-required': meta.status === 'published' && ['title', 'category', 'language', 'access_policy'].includes(name),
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
          <textarea {...props} rows={5} value={value} placeholder="خلاصه‌ای از محتوای منبع، موضوع و مخاطب آن…" />
        ) : (
          <input {...props} value={value} placeholder={options.placeholder} dir={numeric ? 'ltr' : value ? 'auto' : 'rtl'} inputMode={numeric ? 'numeric' : undefined} />
        )}
        {status === 'error' && <p role="status">فهرست {label} دریافت نشد.</p>}
        {errors[name] && <p id={name + '-error'} role="alert" className="mt-1 text-sm text-rose-700 dark:text-rose-300">{errors[name]}</p>}
      </div>
    )
  }

  const archived = meta.status === 'archived'
  const hint = creating ? 'می‌توانید پیش‌نویس ناقص را ذخیره و بعداً تکمیل کنید.'
    : archived ? 'منبع بایگانی شده است.'
    : draft ? 'این پیش‌نویس هنوز در کاتالوگ منتشر نشده است.'
    : 'اگر فایل جدیدی انتخاب نکنید، فایل و جلد فعلی حفظ می‌شوند.'
  const canPublish = draft && !creating && !dirty && !locked

  return (
    <ResourceForm formRef={form} onSubmit={event => { event.preventDefault(); if (dirty) submit(false) }}
      title={creating ? 'پیش‌نویس جدید' : 'ویرایش منبع'} hint={hint}
      aside={!creating && (
        <Link to={detailPath} state={detailState}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-xl text-sm font-bold text-indigo-700 hover:underline dark:text-cyan-300 sm:self-center">
          <ArrowRight size={18} aria-hidden="true" />بازگشت به جزئیات
        </Link>
      )}>
      <fieldset disabled={busy || archived} className="min-w-0 space-y-9 md:space-y-10">
        <section>
          <ResourceBasics files={files} errors={errors} resource={meta} disabled={busy || archived} onSelect={selectFile}>
            {field('title', 'عنوان', { placeholder: 'مثال: مبانی مهندسی نرم‌افزار' })}
            <div className="grid gap-6 sm:grid-cols-2">
              {field('category', 'دسته‌بندی', { choices: categories, status: categoryStatus })}
              {field('language', 'زبان', { choices: LANGUAGE_OPTIONS })}
            </div>
          </ResourceBasics>
          {field('description', 'توضیحات', { multiline: true })}
        </section>

        <section className="border-t border-stone-200 pt-8 dark:border-white/10">
          <SectionHeading icon={Building2} title="پدیدآورندگان و مشخصات نشر" />
          <div className="space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              {field('authors', 'نویسندگان', { choices: Array.from(authorOptions, ([id, name]) => ({ id, name })), multiple: true, status: authorStatus })}
              {field('publisher', 'ناشر', { choices: publishers, status: publisherStatus })}
            </div>
            <BookMetadataFields wide values={values} errors={errors} setField={setField} existing={resource.translators ?? []} />
            <div className="grid gap-6 sm:grid-cols-3">
              {field('publication_year', 'سال انتشار', { numeric: true, placeholder: 'مثال: ۱۴۰۲' })}
              {field('calendar_type', 'نوع تقویم', { choices: calendars })}
              {field('isbn', 'شابک', { numeric: true, placeholder: 'اختیاری' })}
            </div>
          </div>
        </section>

        <section className="border-t border-stone-200 pt-8 dark:border-white/10">
          <SectionHeading icon={ShieldCheck} title="دسترسی و انتشار" />
          <ResourceGroups values={values} errors={errors} setField={setField} />
          {field('access_policy', 'سیاست دسترسی', { choices: ACCESS_POLICY_OPTIONS })}
        </section>
      </fieldset>

      <footer className="mt-9 space-y-4 border-t border-stone-200 pt-7 text-sm leading-7 dark:border-white/10">
        {unsupported && <p>برای ویرایش، دریافت نسخهٔ منبع از سرور لازم است.</p>}
        {draft && dirty && !creating && !locked && <p className="text-slate-600 dark:text-slate-300">پیش از انتشار، تغییرات را ذخیره کنید.</p>}
        {feedback.success && <p role="status" className="text-emerald-700 dark:text-emerald-300">{feedback.success}</p>}
        {feedback.error && <p role="alert" className="break-words rounded-xl bg-rose-50 p-4 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">{feedback.error}</p>}
        <div className="flex flex-col gap-3 sm:flex-row-reverse sm:flex-wrap">
          {feedback.conflict && <button type="button" className="glass-btn-primary min-h-12" onClick={reload}>دریافت نسخهٔ جدید</button>}
          {!archived && <>
            <button type="submit" disabled={busy || locked || !dirty}
              className={'min-h-12 sm:min-w-44 ' + (canPublish || feedback.conflict ? 'glass-btn-secondary' : 'glass-btn-primary')}>
              {busy && dirty ? <LoadingDots inline /> : <Save size={18} aria-hidden="true" />}
              {draft ? 'ذخیره پیش‌نویس' : 'ذخیره تغییرات'}
            </button>
            {draft && !creating && (
              <button type="button" className={'min-h-12 ' + (canPublish ? 'glass-btn-primary' : 'glass-btn-secondary')}
                disabled={busy || !canPublish} onClick={() => submit(true)}>
                {busy && !dirty ? <LoadingDots inline /> : <Send size={18} aria-hidden="true" />}انتشار منبع
              </button>
            )}
          </>}
          {!busy && <Link to={detailPath} state={detailState} className="glass-btn-secondary min-h-12 sm:ml-auto">انصراف</Link>}
        </div>
      </footer>
      {similar && <SimilarResourceDialog matches={similar} onCancel={() => setSimilar(null)}
        onConfirm={() => submit(false, true)} />}
    </ResourceForm>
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
    axiosClient.get(`/resources/${id}/`, { signal: controller.signal, inlineFeedback: true }).then(({ data }) => {
      if (!controller.signal.aborted) setResource(data)
    }).catch(error => {
      if (controller.signal.aborted) return
      setError(error.response?.status || true)
    })
    return () => controller.abort()
  }, [id, attempt])

  if (resource) {
    return <EditForm reload={reload} resource={resource} detailPath={detailPath} detailState={detailState} />
  }

  return (
    <section className="space-y-6">
      <Link to={detailPath} state={detailState} className="glass-btn-secondary">بازگشت به جزئیات</Link>
      {error ? (
        <FeedbackPanel kind={error === 403 ? 'forbidden' : 'error'}
          message={error === 403 ? 'اجازه ویرایش این منبع را ندارید.' : error === 404 ? 'منبع پیدا نشد.' : 'دریافت اطلاعات منبع ممکن نشد.'}
          onRetry={reload} />
      ) : <LoadingDots label="در حال دریافت اطلاعات منبع…" />}
    </section>
  )
}

export default function EditResource() {
  const { id } = useParams()
  const { state } = useLocation()
  if (!id) return <EditForm resource={{ status: 'draft' }} detailPath="/dashboard" />
  return <ResourceEditor key={id} id={id} detailState={state} />
}
