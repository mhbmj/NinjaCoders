import PersianDateTime from '../components/PersianDateTime'
import GlassSelect from '../components/GlassSelect'
import FeedbackPanel from '../components/FeedbackPanel'
import LoadingDots from '../components/LoadingDots'
import ConfirmDialog from '../components/ConfirmDialog'
import React, { useEffect, useRef, useState } from 'react'
import client from '../api/axiosClient'

const endpoint = '/admin/permissions/'
const choices = {
  user: ['کاربر', '/admin/users/'],
  group: ['گروه', '/admin/groups/'],
  resource: ['منبع', '/resources/'],
  collection: ['مجموعه', '/collections/'],
}
const operations = {
  view_metadata: 'مشاهدهٔ مشخصات', preview: 'پیش‌نمایش', online_read: 'مطالعهٔ آنلاین', download: 'دانلود',
}
const button = 'glass-btn-secondary'
const warning = 'text-sm text-rose-700 dark:text-rose-300'

function message(error) {
  const { status, data } = error.response ?? {}
  if (status === 403) return 'اجازهٔ مدیریت مجوزها را ندارید.'
  if (status === 404) return 'سرویس یا رکورد موردنظر در دسترس نیست.'
  if (status === 409 || data?.code === 'duplicate_permission') return 'این مجوز قبلاً ثبت شده است.'
  const detail = Object.values(data?.errors ?? {}).flat()[0] || data?.detail
  if (typeof detail === 'string' && /[آ-ی]/.test(detail)) return detail
  return 'درخواست انجام نشد. دوباره تلاش کنید.'
}

function useList(url) {
  const [query, setQuery] = useState({ page: 1 })
  const [result, setResult] = useState(null)
  function load(page) {
    setResult(null)
    setQuery({ page })
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    client.get(url, { params: query, signal, inlineFeedback: true }).then(({ data }) => {
      const rows = Array.isArray(data) ? data : data?.results
      if (!Array.isArray(rows)) throw new Error('Invalid list')
      if (!signal.aborted) setResult({ rows, next: Boolean(data.next) })
    }).catch(error => {
      if (!signal.aborted) setResult(error.response?.status === 404 && query.page === 1
        ? { unavailable: true } : { error: message(error), forbidden: error.response?.status === 403 })
    })
    return () => controller.abort()
  }, [url, query])
  const { page } = query
  const controls = !result ? <LoadingDots label="در حال دریافت…" /> : result.unavailable ? (
    <p role="status">این فهرست در حال توسعه است.</p>
  ) : result.error ? (
    <FeedbackPanel kind={result.forbidden ? 'forbidden' : 'error'} message={result.error} onRetry={() => load(page)} />
  ) : (page > 1 || result.next) && (
    <div className="flex items-center gap-2">
      <button type="button" className={button} disabled={page === 1} onClick={() => load(page - 1)}>قبلی</button>
      {page.toLocaleString('fa-IR')}
      <button type="button" className={button} disabled={!result.next} onClick={() => load(page + 1)}>بعدی</button>
    </div>
  )
  return { rows: result?.rows, controls, load, unavailable: result?.unavailable, page }
}

function PermissionSelect({ name, error, clear, ...props }) {
  const [value, setValue] = useState('')
  const errorId = name + '-error'
  return <div className="mt-2">
    <input type="hidden" name={name} value={value} />
    <GlassSelect {...props} id={name} value={value}
      onSelect={key => { setValue(key); clear(name) }}
      className={'glass-field' + (error ? ' glass-field-invalid' : '')}
      aria-required="true" aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
    {error && <p id={errorId} role="alert" className={warning + ' mt-2'}>{error}</p>}
  </div>
}

function Options({ kind, error, clear }) {
  const [label, url] = choices[kind]
  const { rows, controls, page } = useList(url)
  return <>
    <PermissionSelect key={page} disabled={!rows?.length} aria-label={'انتخاب ' + label}
      name={kind + '_id'} error={error} clear={clear}
      placeholder={rows?.length === 0 ? 'موردی پیدا نشد' : 'انتخاب ' + label}
      options={(rows ?? []).map(item => ({
        id: item.id, label: (item.username || item.title || item.name || label) + ' (#' + item.id + ')',
      }))} />
    {controls}
  </>
}

function Picker({ label, kinds, errors, clear }) {
  const [kind, setKind] = useState(kinds[0])
  const id = kinds[0] + '-kind'
  return <div className="min-w-0">
    <label htmlFor={id}>{label}</label>
    <div className="mt-2">
      <GlassSelect id={id} placeholder={label} value={kind} searchable={false}
        options={kinds.map(value => ({ value, label: choices[value][0] }))}
        onSelect={key => {
          if (key !== kind) {
            clear(kind + '_id')
            setKind(key)
          }
        }} />
    </div>
    <Options key={kind} kind={kind} error={errors[kind + '_id']} clear={clear} />
  </div>
}

function describe(row, kind) {
  const value = row[kind]
  const id = row[kind + '_id'] ?? value?.id ?? value
  if (id == null) return null
  return choices[kind][0] + ' ' + (value?.username || value?.title || value?.name || '') + ' #' + id
}

function format(date) {
  return new Date(date).toLocaleString('fa-IR-u-ca-persian', { dateStyle: 'short', timeStyle: 'short' })
}

function statusOf(row) {
  if (row.revoked_at) return 'لغوشده'
  if (!row.is_active) return 'غیرفعال'
  if (row.end_date && Date.parse(row.end_date) <= Date.now()) return 'منقضی'
  if (Date.parse(row.start_date) > Date.now()) return 'زمان‌بندی‌شده'
  return 'فعال'
}

function rangeError({ start_date, end_date }, now = new Date()) {
  if (!end_date || end_date > (start_date ?? now)) return ''
  return start_date ? 'تاریخ و ساعت پایان اعتبار باید بعد از شروع اعتبار باشد.'
    : 'وقتی شروع اعتبار خالی است، تاریخ و ساعت پایان باید در آینده باشد.'
}

const selectionLabels = {
  user_id: 'کاربر', group_id: 'گروه', resource_id: 'منبع', collection_id: 'مجموعه', permission_type: 'نوع مجوز',
}

function grantErrors(data, body) {
  const fields = data?.errors ?? data
  const errors = {}
  for (const [key, label] of Object.entries(selectionLabels)) {
    if (!(key in body)) continue
    const raw = fields?.[key] ?? fields?.[key.replace(/_id$/, '')]
    const text = Array.isArray(raw) ? raw[0] : raw
    if (text) errors[key] = typeof text === 'string' && /[آ-ی]/.test(text)
      ? text : label + ' انتخاب‌شده معتبر نیست.'
  }
  for (const [key, label] of [['start_date', 'شروع'], ['end_date', 'پایان']]) {
    const raw = fields?.[key]
    const text = Array.isArray(raw) ? raw[0] : raw
    if (text) errors[key] = typeof text === 'string' && /[آ-ی]/.test(text)
      ? text : 'تاریخ یا ساعت ' + label + ' اعتبار معتبر نیست.'
  }
  return errors
}

export default function ManagePermissions() {
  const { rows, controls, load, unavailable } = useList(endpoint)
  const [confirm, setConfirm] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [busy, setBusy] = useState(false)
  const [dates, setDates] = useState({})
  const [errors, setErrors] = useState({})

  function clearSelection(key) {
    setFeedback(null)
    setErrors(current => ({ ...current, [key]: '' }))
  }

  function changeDate(key, date) {
    const next = { ...dates, [key]: date }
    setDates(next)
    setFeedback(null)
    setErrors({ ...errors, [key]: '', range: rangeError(next) })
  }

  const [formKey, setFormKey] = useState(0)
  const lock = useRef(false)

  async function save(id, body) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setFeedback(null)
    try {
      if (id) await client.post(endpoint + id + '/revoke/')
      else await client.post(endpoint, body)
      if (!id) {
        setDates({})
        setErrors({})
        setFormKey(key => key + 1)
      }
      setConfirm(null)
      setFeedback({ text: id ? 'مجوز لغو شد.' : 'مجوز ثبت شد.' })
      load(1)
    } catch (error) {
      const fieldErrors = !id && grantErrors(error.response?.data, body)
      if (fieldErrors && Object.keys(fieldErrors).length) setErrors(fieldErrors)
      else setFeedback({ error: true, text: message(error) })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function grant(event) {
    event.preventDefault()
    const form = event.currentTarget
    const body = Object.fromEntries(new FormData(form))
    for (const kind of Object.keys(choices)) {
      const key = kind + '_id'
      if (body[key]) body[key] = Number(body[key])
    }
    const now = new Date()
    const range = rangeError(dates, now)
    const missing = {}
    for (const [key, label] of Object.entries(selectionLabels)) {
      if (body[key] === '') missing[key] = 'لطفاً ' + label + ' را انتخاب کنید.'
    }
    const firstMissing = Object.keys(missing)[0]
    if (range || firstMissing) {
      setFeedback(null)
      setErrors({ ...errors, ...missing, range })
      if (firstMissing) form.querySelector('#' + firstMissing)?.focus()
      return
    }
    setErrors({})
    save(null, { ...body, start_date: (dates.start_date ?? now).toISOString(), end_date: dates.end_date?.toISOString() ?? null })
  }

  if (unavailable) return (
    <section className="glass-card space-y-4 p-5">
      <h1 className="text-2xl font-black">مجوزهای دسترسی</h1>
      <p role="status">مدیریت مجوزها در حال توسعه است. اعطا و لغو مجوز پس از راه‌اندازی سرویس فعال می‌شود.</p>
    </section>
  )

  return <div className="space-y-5">
    <section className="glass-card space-y-5 p-5 sm:p-7">
      <h1 className="text-2xl font-black">مجوزهای دسترسی</h1>
      <form noValidate key={formKey} onSubmit={grant}>
        <fieldset disabled={busy || confirm !== null} className="grid min-w-0 gap-4 text-sm font-medium sm:grid-cols-2">
          <Picker errors={errors} clear={clearSelection} label="دریافت‌کننده" kinds={['user', 'group']} />
          <Picker errors={errors} clear={clearSelection} label="محدودهٔ دسترسی" kinds={['resource', 'collection']} />
          <div className="sm:col-span-2">
            <label htmlFor="permission_type">نوع مجوز</label>
            <PermissionSelect name="permission_type" error={errors.permission_type} clear={clearSelection}
              placeholder="انتخاب عملیات" searchable={false}
              options={Object.entries(operations).map(([value, label]) => ({ value, label }))} />
          </div>
          <PersianDateTime label="شروع اعتبار" value={dates.start_date} error={errors.start_date}
            onChange={date => changeDate('start_date', date)} />
          <PersianDateTime label="پایان اعتبار" value={dates.end_date} error={errors.range || errors.end_date}
            onChange={date => changeDate('end_date', date)} />
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">با خالی گذاشتن تاریخ‌ها، مجوز از همین لحظه و بدون انقضا فعال می‌شود.</p>
            <button className="glass-btn-primary min-h-11 px-6 disabled:opacity-50">{busy && confirm === null && <LoadingDots inline />} اعطای مجوز</button>
          </div>
        </fieldset>
      </form>
    </section>
    {confirm === null && feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? warning : 'text-emerald-800 dark:text-emerald-300'}>{feedback.text}</p>}
    <section className="glass-card space-y-4 p-5 sm:p-7">
      <h2 className="text-lg font-bold">مجوزهای ثبت‌شده</h2>
      {rows?.length === 0 && <FeedbackPanel message="هنوز مجوزی ثبت نشده است." />}
      {rows?.map(row => {
        const status = statusOf(row)
        return <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-sm dark:border-white/10">
          <div className="space-y-2 break-words">
            <strong>{describe(row, 'user') || describe(row, 'group')} · {operations[row.permission_type]} · {describe(row, 'resource') || describe(row, 'collection')}</strong>
            <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">{status} · از {format(row.start_date)} {row.end_date ? 'تا ' + format(row.end_date) : 'بدون انقضا'}</p>
          </div>
          {confirm === row.id && (
            <ConfirmDialog title="لغو مجوز" action="تأیید لغو" kind="revoke" busy={busy} error={feedback?.text}
              onCancel={() => { setConfirm(null); setFeedback(null) }} onConfirm={() => save(row.id)}>
              مجوز «{operations[row.permission_type]}» برای {describe(row, 'user') || describe(row, 'group')} روی {describe(row, 'resource') || describe(row, 'collection')} لغو شود؟
            </ConfirmDialog>
          )}
          {row.is_active && !row.revoked_at && status !== 'منقضی' &&
            <button disabled={busy} className={button + ' ' + warning} onClick={() => { setConfirm(row.id); setFeedback(null) }}>لغو مجوز</button>}
        </article>
      })}
      <fieldset disabled={busy || confirm !== null}>{controls}</fieldset>
    </section>
  </div>
}
