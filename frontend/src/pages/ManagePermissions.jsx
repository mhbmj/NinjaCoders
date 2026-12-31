import { KeyRound, ListChecks, Plus, Info } from 'lucide-react'
import toast from 'react-hot-toast'
import PermissionRow from '../components/PermissionRow'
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
  if (data?.code === 'already_revoked') return 'این مجوز قبلاً لغو شده است.'
  if (data?.code === 'duplicate_permission' && data.conflicts?.length) {
    const labels = data.conflicts.map(key => operations[key]).join('، ')
    return 'مجوز «' + labels + '» در این بازه قبلاً ثبت شده است. برای ثبت بقیه، موارد تکراری را از انتخاب‌ها حذف کنید.'
  }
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
      if (!signal.aborted) setResult({ rows, count: data.count ?? rows.length, next: Boolean(data.next) })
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
  function replaceRow(updated) {
    setResult(current => ({ ...current, rows: current.rows.map(row => row.id === updated.id ? updated : row) }))
  }
  return { rows: result?.rows, count: result?.count, controls, load, replaceRow, unavailable: result?.unavailable, page }
}

function PermissionSelect({ name, error, clear, multiple = false, ...props }) {
  const [value, setValue] = useState(multiple ? [] : '')
  const values = multiple ? value : [value]
  const errorId = name + '-error'
  return <div className="mt-2">
    {(values.length ? values : ['']).map(key =>
      <input key={key} type="hidden" name={name} value={key} />)}
    <GlassSelect {...props} id={name} value={value} multiple={multiple}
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
    const field = key === 'permission_type' && body.permission_types ? 'permission_types' : key
    if (!(field in body)) continue
    const raw = fields?.[field] ?? fields?.[field.replace(/_id$/, '')]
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
  const { rows, count, controls, load, replaceRow, unavailable, page } = useList(endpoint)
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
      if (id) {
        const { data } = await client.post(endpoint + id + '/revoke/')
        if (data?.id === id && data.revoked_at) replaceRow(data)
        else load(page)
        setConfirm(null)
        requestAnimationFrame(() => confirm.trigger?.focus({ preventScroll: true }))
        toast.success('مجوز «' + operations[confirm.row.permission_type] + '» لغو شد.')
      } else {
        await client.post(endpoint, body)
        setDates({})
        setErrors({})
        setFormKey(key => key + 1)
        toast.success(body.permission_types
          ? body.permission_types.length.toLocaleString('fa-IR') + ' مجوز ثبت شد.'
          : 'مجوز ثبت شد.')
        load(1)
      }
    } catch (error) {
      const fieldErrors = !id && grantErrors(error.response?.data, body)
      if (fieldErrors && Object.keys(fieldErrors).length) setErrors(fieldErrors)
      else setFeedback(message(error))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function grant(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const body = Object.fromEntries(fields)
    const selected = fields.getAll('permission_type')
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
    if (selected.length > 1) {
      body.permission_types = selected
      delete body.permission_type
    }
    save(null, { ...body, start_date: (dates.start_date ?? now).toISOString(), end_date: dates.end_date?.toISOString() ?? null })
  }

  if (unavailable) return (
    <section className="glass-card space-y-4 p-5">
      <h1 className="text-2xl font-black">مجوزهای دسترسی</h1>
      <p role="status">مدیریت مجوزها در حال توسعه است. اعطا و لغو مجوز پس از راه‌اندازی سرویس فعال می‌شود.</p>
    </section>
  )

  return <div className="space-y-5">
    <section className="glass-card space-y-5 p-4 sm:p-6">
      <h1 className="flex items-center gap-3 text-xl font-black sm:text-2xl">
        <KeyRound aria-hidden="true" size={24} className="text-indigo-700 dark:text-cyan-300" />
        مجوزهای دسترسی
      </h1>
      <form noValidate key={formKey} onSubmit={grant}>
        <fieldset disabled={busy || confirm !== null} className="grid min-w-0 gap-5 text-sm font-semibold sm:grid-cols-2">
          <Picker errors={errors} clear={clearSelection} label="دریافت‌کننده" kinds={['user', 'group']} />
          <Picker errors={errors} clear={clearSelection} label="محدودهٔ دسترسی" kinds={['resource', 'collection']} />
          <div className="grid min-w-0 gap-5 border-t border-slate-200 pt-5 dark:border-white/10 sm:col-span-2 sm:grid-cols-2 md:grid-cols-3">
            <div className="min-w-0 sm:col-span-2 md:col-span-1">
              <label htmlFor="permission_type">نوع مجوز</label>
              <PermissionSelect name="permission_type" error={errors.permission_type} clear={clearSelection}
                placeholder="یک یا چند عملیات" searchable={false} multiple removeLabel="حذف انتخاب"
                options={Object.entries(operations).map(([value, label]) => ({ value, label }))} />
            </div>
            <PersianDateTime label="شروع اعتبار" value={dates.start_date} error={errors.start_date}
              onChange={date => changeDate('start_date', date)} />
            <PersianDateTime label="پایان اعتبار" value={dates.end_date} error={errors.range || errors.end_date}
              onChange={date => changeDate('end_date', date)} />
          </div>
          {confirm === null && feedback && <p role="alert" className={warning + ' sm:col-span-2'}>{feedback}</p>}
          <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-xs font-medium leading-6 text-slate-600 dark:text-slate-300">
              <Info aria-hidden="true" className="mt-1 shrink-0" size={16} />
              اگر تاریخی انتخاب نکنید، مجوز از همین حالا و بدون انقضا فعال می‌شود.
            </p>
            <button className="glass-btn-primary min-h-11 shrink-0 px-6 disabled:opacity-50">
              {busy && confirm === null ? <LoadingDots inline /> : <Plus aria-hidden="true" size={18} />} اعطای مجوز
            </button>
          </div>
        </fieldset>
      </form>
    </section>
    <section className="glass-card space-y-4 p-3 sm:p-6" aria-labelledby="registered-permissions">
      <h2 id="registered-permissions" className="flex items-center gap-2.5 px-1 pt-1 text-lg font-bold sm:p-0">
        <ListChecks size={22} aria-hidden="true" className="text-indigo-700 dark:text-cyan-300" />
        مجوزهای ثبت‌شده
        {count > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold leading-5 text-slate-600 dark:bg-white/10 dark:text-slate-300">
          {count.toLocaleString('fa-IR')}
        </span>}
      </h2>
      {rows?.length === 0 && <FeedbackPanel message="هنوز مجوزی ثبت نشده است." />}
      {rows?.length > 0 && <div className="space-y-2.5">
        {rows.map(row => <PermissionRow key={row.id} row={row} operation={operations[row.permission_type]} busy={busy}
          onRevoke={trigger => { setConfirm({ row, trigger }); setFeedback(null) }} />)}
      </div>}
      {controls && <fieldset disabled={busy || confirm !== null}>{controls}</fieldset>}
    </section>
    {confirm && <ConfirmDialog title="لغو مجوز" action="تأیید لغو" kind="revoke" busy={busy} error={feedback}
      onCancel={() => { setConfirm(null); setFeedback(null) }} onConfirm={() => save(confirm.row.id)}>
      مجوز «{operations[confirm.row.permission_type]}» برای {describe(confirm.row, 'user') || describe(confirm.row, 'group')} روی {describe(confirm.row, 'resource') || describe(confirm.row, 'collection')} لغو شود؟
    </ConfirmDialog>}
  </div>
}
