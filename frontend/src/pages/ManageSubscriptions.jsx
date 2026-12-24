import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useRef, useState } from 'react'
import { Search, X, CreditCard, UsersRound, SearchX, RefreshCw, ArrowRightLeft } from 'lucide-react'
import UserDirectory, { DirectoryHeader, Identity } from '../components/UserDirectory'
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

function Retry({ error, retry }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 py-8">
      <p role="alert" className={warning}>{error}</p>
      <button className={secondary} onClick={retry}><RefreshCw size={16} />تلاش دوباره</button>
    </div>
  )
}

function UserPicker({ select, query, setQuery }) {
  const [result, setResult] = useState(null)
  const [input, setInput] = useState(query.search)
  const term = input.trim()
  const pending = term !== query.search
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setQuery({ page: 1, search: term }), 250)
    return () => clearTimeout(timer)
  }, [term, pending, setQuery])

  useEffect(() => {
    const controller = new AbortController()
    client.get('/admin/users/', { params: query, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ query, users: rows(data), count: data.count, next: Boolean(data.next) })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ query, error: message(error) })
    })
    return () => controller.abort()
  }, [query])

  const loading = pending || result?.query !== query
  const clear = () => {
    setInput('')
    if (query.search) setQuery({ page: 1, search: '' })
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <div className="flex items-center gap-2">
          <UsersRound size={20} className="text-indigo-700 dark:text-cyan-300" />
          <h2 className="font-bold">انتخاب کاربر</h2>
          {!loading && Number.isInteger(result.count) && <span className="text-sm text-slate-500 dark:text-slate-300">({toPersianDigits(result.count)})</span>}
        </div>
        <form className="relative w-full sm:max-w-sm" role="search" onSubmit={event => {
          event.preventDefault()
          setQuery({ page: 1, search: term })
        }}>
          <input name="search" aria-label="جست‌وجوی کاربران" placeholder="جست‌وجوی نام کاربری یا ایمیل" className="glass-field px-11"
            value={input} onChange={event => setInput(event.target.value)} />
          <button aria-label="جست‌وجو" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-indigo-700 dark:text-cyan-300"><Search size={19} /></button>
          {input && <button type="button" aria-label="پاک کردن جست‌وجو" className="absolute inset-y-0 left-0 grid w-11 place-items-center" onClick={clear}><X size={16} /></button>}
        </form>
      </div>
      <DirectoryHeader action="اشتراک" />
      {loading ? <div className="py-10"><LoadingDots label="در حال دریافت کاربران…" /></div> : result.error ? (
        <Retry error={result.error} retry={() => setQuery({ ...query })} />
      ) : (
        <>
          <UserDirectory accounts={result.users} select={select} />
          {!result.users.length && <div role="status" className="flex flex-col items-center gap-3 py-12">
            <SearchX size={32} className="text-slate-400" />
            <p>کاربری پیدا نشد.</p>
            {query.search && <button className={secondary} onClick={clear}>نمایش همهٔ کاربران</button>}
          </div>}
          {(result.next || query.page > 1) && <nav aria-label="صفحه‌بندی کاربران" className="flex items-center justify-between border-t border-slate-200 p-4 text-sm dark:border-white/10">
            <button className={secondary} disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>قبلی</button>
            صفحهٔ {toPersianDigits(query.page)}
            <button className={secondary} disabled={!result.next} onClick={() => setQuery({ ...query, page: query.page + 1 })}>بعدی</button>
          </nav>}
        </>
      )}
    </>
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
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-5 dark:border-white/10">
        <h2 className="min-w-0 flex-1 text-lg"><Identity user={user} /></h2>
        <button className={secondary} onClick={back} disabled={busy}><ArrowRightLeft size={16} />تغییر کاربر</button>
      </div>
      {success && <p role="status" className="font-bold text-emerald-700 dark:text-emerald-300">{success}</p>}
      {!result ? <LoadingDots label="در حال دریافت اشتراک…" /> : result.error ? (
        <Retry error={result.error} retry={refresh} />
      ) : (
        <>
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5 dark:border-white/10 dark:bg-slate-800">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-indigo-800 dark:text-cyan-300"><CreditCard size={18} />وضعیت اشتراک</h3>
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
                <button className={operation.type === 'cancel' ? 'glass-btn-danger' : primary} disabled={busy} onClick={submit}>
                  {busy ? <><LoadingDots inline /> در حال ثبت…</> : error ? 'تلاش دوباره' : 'تأیید ' + actions[operation.type]}
                </button>
                <button className={secondary} disabled={busy} onClick={() => { setOperation(null); setError('') }}>انصراف</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              {!active && current?.status !== 'scheduled' && <button className={primary} disabled={!plan} onClick={() => confirm('activate')}>فعال‌سازی اشتراک</button>}
              {current && current.status !== 'scheduled' && <button className={active ? primary : secondary} disabled={!plan} onClick={() => confirm('renew')}>تمدید اشتراک</button>}
              {active && <button className={'glass-btn-danger'} onClick={() => confirm('cancel')}>لغو اشتراک</button>}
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
  const [query, setQuery] = useState({ search: '', page: 1 })
  return (
    <section className="min-w-0 space-y-5">
      <h1 className="text-2xl font-black">مدیریت اشتراک‌ها</h1>
      <div className="glass-card overflow-hidden">
        {user ? <Account key={user.id} user={user} back={() => setUser(null)} /> :
          <UserPicker select={setUser} query={query} setQuery={setQuery} />}
      </div>
    </section>
  )
}
