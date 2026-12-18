import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useRef, useState } from 'react'
import { Search, UserRound } from 'lucide-react'
import client from '../api/axiosClient'
import { toPersianDigits } from '../utils/digits'
import { SubscriptionStatus } from './Subscriptions'

const endpoint = '/admin/subscriptions/'
const primary = 'glass-btn-primary'
const secondary = 'glass-btn-secondary'
const warning = 'text-sm font-medium text-rose-700 dark:text-rose-300'
const actions = { activate: 'فعال‌سازی', renew: 'تمدید', cancel: 'لغو' }
const failures = {
  already_active: 'این کاربر اشتراک فعال دارد. از گزینهٔ تمدید استفاده کنید.',
  already_canceled: 'این اشتراک قبلاً لغو شده است.',
  invalid_plan: 'طرح انتخاب‌شده معتبر یا فعال نیست.',
}

function message(error) {
  const { status, data } = error.response ?? {}
  if (status === 403) return 'اجازهٔ مدیریت اشتراک‌ها را ندارید.'
  if (status === 404) return 'سرویس یا اطلاعات موردنظر در دسترس نیست.'
  if (failures[data?.code]) return failures[data.code]
  const detail = data?.errors?.plan_id ?? data?.errors?.user_id ?? data?.detail
  if (/[آ-ی]/.test(detail)) return String(detail)
  if (status === 409) return 'وضعیت اشتراک تغییر کرده است. اطلاعات را به‌روز کنید.'
  return 'درخواست انجام نشد. دوباره تلاش کنید.'
}

function rows(data) {
  const list = Array.isArray(data) ? data : data?.results
  if (!Array.isArray(list)) throw new Error('Invalid list response')
  return list
}

async function allPages(url, params, signal) {
  const items = []
  for (let page = 1; ; page++) {
    const { data } = await client.get(url, { params: { ...params, page }, signal })
    const batch = rows(data)
    if (!batch.length && data.next) throw new Error('Invalid pagination')
    items.push(...batch)
    if (!data.next || signal.aborted) return items
  }
}

function UserPicker({ select }) {
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    client.get('/admin/users/', { params: query, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ users: rows(data), next: Boolean(data.next) })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error: message(error) })
    })
    return () => controller.abort()
  }, [query])

  function load(page, search = query.search) {
    setResult(null)
    setQuery({ page, search })
  }

  return (
    <div className="space-y-4">
      <form className="flex gap-2" role="search" onSubmit={event => {
        event.preventDefault()
        load(1, event.currentTarget.elements.search.value.trim())
      }}>
        <input name="search" aria-label="جست‌وجوی کاربران" placeholder="نام کاربری یا ایمیل" className="glass-field min-w-0 flex-1" />
        <button aria-label="جست‌وجو" className={primary}><Search size={19} /></button>
      </form>
      {!result ? <LoadingDots label="در حال دریافت کاربران…" /> : result.error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className={warning}>{result.error}</p>
          <button className={secondary} onClick={() => load(query.page)}>تلاش دوباره</button>
        </div>
      ) : (
        <>
          {!result.users.length && <p>کاربری پیدا نشد.</p>}
          <ul className="divide-y divide-slate-200 dark:divide-white/10">
            {result.users.map(user => (
              <li key={user.id}>
                <button className="flex w-full items-center gap-3 rounded-xl px-2 py-4 text-start hover:bg-indigo-50 dark:hover:bg-white/5"
                  aria-label={'انتخاب ' + user.username} onClick={() => select(user)}>
                  <UserRound size={20} className="shrink-0 text-indigo-600 dark:text-cyan-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold"><bdi>{user.username}</bdi> {user.first_name} {user.last_name}</span>
                    <bdi className="block truncate text-start text-sm text-slate-600 dark:text-slate-300">{user.email}</bdi>
                  </span>
                  <span className="text-sm font-bold text-indigo-700 dark:text-cyan-300">انتخاب</span>
                </button>
              </li>
            ))}
          </ul>
          {(result.next || query.page > 1) && <nav aria-label="صفحه‌بندی کاربران" className="flex items-center justify-between">
            <button className={secondary} disabled={query.page === 1} onClick={() => load(query.page - 1)}>قبلی</button>
            صفحهٔ {toPersianDigits(query.page)}
            <button className={secondary} disabled={!result.next} onClick={() => load(query.page + 1)}>بعدی</button>
          </nav>}
        </>
      )}
    </div>
  )
}

function Account({ user, back }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [planId, setPlanId] = useState('')
  const [operation, setOperation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const lock = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const [history, plans] = await Promise.all([
        allPages(endpoint, { user_id: user.id }, signal),
        allPages('/subscription-plans/', {}, signal).catch(() => null),
      ])
      if (signal.aborted) return
      if (history.some(row => {
        const owner = row.user?.id ?? row.user_id
        return (owner != null && String(owner) !== String(user.id)) ||
          !row.id || !['active', 'scheduled', 'expired', 'canceled'].includes(row.status)
      })) throw new Error('Invalid subscription history')
      const current = history.find(row => row.status === 'active') ??
        history.find(row => row.status === 'scheduled') ??
        history.sort((a, b) => Date.parse(b.end_date) - Date.parse(a.end_date) || b.id - a.id)[0]
      const available = plans?.filter(plan => plan.is_active !== false)
      setResult({ current, plans: available })
      setPlanId(String(available?.find(plan => plan.id === current?.plan?.id)?.id ?? ''))
    }
    load().catch(reason => {
      if (!signal.aborted) setResult({ error: message(reason) })
    })
    return () => controller.abort()
  }, [user.id, attempt])

  function refresh() {
    setResult(null)
    setOperation(null)
    setError('')
    setAttempt(value => value + 1)
  }

  const current = result?.current
  const plan = result?.plans?.find(item => String(item.id) === planId)
  const active = current?.status === 'active'
  function confirm(type) {
    setError('')
    setSuccess('')
    setOperation({ type, key: type === 'cancel' ? null : crypto.randomUUID() })
  }

  async function submit() {
    if (lock.current || !operation) return
    const { type, key } = operation
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (type === 'cancel') {
        await client.post(endpoint + current.id + '/cancel/', {})
      } else {
        const renew = type === 'renew'
        const url = renew ? endpoint + current.id + '/renew/' : endpoint
        const body = renew ? { plan_id: plan.id } : { user_id: user.id, plan_id: plan.id }
        await client.post(url, body, { headers: { 'Idempotency-Key': key } })
      }
      setSuccess({ activate: 'اشتراک فعال شد.', renew: 'اشتراک تمدید شد.', cancel: 'اشتراک لغو شد.' }[type])
      refresh()
    } catch (reason) {
      const status = reason.response?.status
      if (status >= 400 && status < 500 && status !== 408) setOperation(null)
      setError(message(reason))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold"><bdi>{user.username}</bdi> {user.first_name} {user.last_name}</h2>
          <bdi className="text-sm text-slate-600 dark:text-slate-300">{user.email}</bdi>
        </div>
        <button className={secondary} onClick={back} disabled={busy}>تغییر کاربر</button>
      </div>
      {success && <p role="status" className="font-bold text-emerald-700 dark:text-emerald-300">{success}</p>}
      {!result ? <LoadingDots label="در حال دریافت اشتراک…" /> : result.error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className={warning}>{result.error}</p>
          <button className={secondary} onClick={refresh}>تلاش دوباره</button>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5 dark:border-white/10 dark:bg-slate-800">
            {current ? <SubscriptionStatus data={{ subscription: current }} /> : <p>برای این کاربر اشتراکی ثبت نشده است.</p>}
          </div>
          {current?.status !== 'scheduled' && (result.plans?.length ? (
            <div>
              <label htmlFor="plan" className="mb-2 block text-sm font-bold">طرح اشتراک</label>
              <select id="plan" className="glass-field" value={planId} disabled={Boolean(operation)}
                onChange={event => { setPlanId(event.target.value); setError(''); setSuccess('') }}>
                <option value="">انتخاب طرح</option>
                {result.plans.map(item => (
                  <option key={item.id} value={item.id}>{toPersianDigits(item.title)} · {toPersianDigits(item.duration_days)} روز</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p>{result.plans ? 'طرح فعالی موجود نیست.' : 'طرح‌ها دریافت نشدند.'}</p>
              <button className={secondary} onClick={refresh} disabled={busy}>دریافت مجدد طرح‌ها</button>
            </div>
          ))}
          {error && <p role="alert" className={warning}>{error}</p>}
          {operation ? (
            <div className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-600">
              <p className="font-bold">{actions[operation.type]} اشتراک <bdi>{user.username}</bdi> برای طرح «{operation.type === 'cancel' ? current.plan?.title : plan.title}» تأیید می‌شود؟</p>
              {operation.type === 'cancel' && <p className="text-sm">دسترسی مبتنی بر اشتراک قطع می‌شود. مجوزهای اختصاصی باقی می‌مانند.</p>}
              {operation.type === 'renew' && <p className="text-sm">{active ? 'مدت طرح به پایان اعتبار فعلی اضافه می‌شود.' : 'اعتبار جدید از زمان تمدید محاسبه می‌شود.'}</p>}
              <div className="flex flex-wrap gap-3">
                <button className={primary} disabled={busy} onClick={submit}>
                  {busy ? <><LoadingDots inline /> در حال ثبت…</> : error ? 'تلاش دوباره' : 'تأیید ' + actions[operation.type]}
                </button>
                <button className={secondary} disabled={busy} onClick={() => { setOperation(null); setError('') }}>انصراف</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              {!active && current?.status !== 'scheduled' && <button className={primary} disabled={!plan} onClick={() => confirm('activate')}>فعال‌سازی اشتراک</button>}
              {current && current.status !== 'scheduled' && <button className={active ? primary : secondary} disabled={!plan} onClick={() => confirm('renew')}>تمدید اشتراک</button>}
              {active && <button className={secondary + ' ' + warning} onClick={() => confirm('cancel')}>لغو اشتراک</button>}
              {error && <button className={secondary} onClick={refresh}>به‌روزرسانی اطلاعات</button>}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function ManageSubscriptions() {
  const [user, setUser] = useState(null)
  return (
    <section className="glass-card space-y-5 p-4 sm:p-7">
      <h1 className="text-2xl font-black">مدیریت اشتراک‌ها</h1>
      {user ? <Account key={user.id} user={user} back={() => setUser(null)} /> : <UserPicker select={setUser} />}
    </section>
  )
}
