import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, Download } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'
import { toPersianDigits } from '../utils/digits'

const dates = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'long', timeZone: 'Asia/Tehran' })
const numbers = new Intl.NumberFormat('fa-IR')
const statuses = {
  active: ['فعال', 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'],
  expired: ['منقضی‌شده', 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'],
  canceled: ['لغوشده', 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200'],
}

function formatDate(value) {
  const date = new Date(value)
  return value && Number.isFinite(date.getTime()) ? dates.format(date) : 'نامشخص'
}

export function SubscriptionStatus({ data }) {
  if (data.has_subscription === false) return <p>اشتراکی برای حساب شما ثبت نشده است.</p>
  const subscription = data.subscription
  const status = statuses[subscription?.status]
  if (!subscription?.plan || !status) return <p role="alert">وضعیت اشتراک مشخص نیست.</p>
  const [label, color] = status
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="break-words text-xl font-bold">{toPersianDigits(subscription.plan.title)}</h3>
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${color}`}>{label}</span>
      </div>
      <dl className="mt-5 grid gap-4 border-t border-slate-200 pt-5 dark:border-white/15 sm:grid-cols-3">
        <div><dt>شروع اشتراک</dt><dd className="mt-1 font-bold">{formatDate(subscription.start_date)}</dd></div>
        <div><dt>پایان اشتراک</dt><dd className="mt-1 font-bold">{formatDate(subscription.end_date)}</dd></div>
        {subscription.status === 'active' && Number.isFinite(subscription.days_remaining) && (
          <div><dt>اعتبار باقی‌مانده</dt><dd className="mt-1 font-bold">{numbers.format(subscription.days_remaining)} روز</dd></div>
        )}
      </dl>
    </>
  )
}

function Plans({ data }) {
  const rows = Array.isArray(data) ? data : data.results
  if (!Array.isArray(rows)) return <p role="alert">اطلاعات طرح‌ها قابل نمایش نیست.</p>
  const active = rows.filter(plan => plan.is_active !== false)
  if (!active.length) return <p>در حال حاضر طرح فعالی وجود ندارد.</p>
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {active.map(plan => (
        <article key={plan.id} className="glass-card flex min-w-0 flex-col gap-5 p-6">
          <h3 className="break-words text-xl font-bold">{toPersianDigits(plan.title)}</h3>
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <p className="flex items-center gap-2"><CalendarDays size={18} aria-hidden="true" />{numbers.format(plan.duration_days)} روز</p>
            <p className="flex items-center gap-2"><Download size={18} aria-hidden="true" />{plan.download_limit == null ? 'سقف دانلود نامشخص' : `${numbers.format(plan.download_limit)} دانلود`}</p>
          </div>
          <div className="mt-auto flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-200 pt-4 dark:border-white/15">
            <span className="text-sm">قیمت</span>
            <span className="text-xl font-black text-blue-700 dark:text-cyan-300">{numbers.format(plan.price)}</span>
          </div>
        </article>
      ))}
    </div>
  )
}

function SubscriptionSection({ path, children }) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get(path, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ data })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error: error.response?.status })
    })
    return () => controller.abort()
  }, [path, attempt])

  if (!result) return <LoadingDots label="در حال دریافت اطلاعات…" />
  if (result.data) return children(result.data)
  if (result.error === 403) return <p role="alert">دسترسی به این بخش برای حساب شما مجاز نیست.</p>
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert">{result.error === 404 ? 'سرویس اشتراک هنوز در دسترس نیست.' : 'دریافت اطلاعات ممکن نشد.'}</p>
      <button type="button" className="rounded-xl px-3 py-3 font-bold text-blue-700 hover:underline dark:text-cyan-300" onClick={() => {
        setResult(null)
        setAttempt(value => value + 1)
      }}>تلاش دوباره</button>
    </div>
  )
}

function previewData(status) {
  const results = [
    { id: 1, title: 'اشتراک یک‌ماهه', duration_days: 30, download_limit: 10, price: '150000.00' },
    { id: 2, title: 'اشتراک سه‌ماهه', duration_days: 90, download_limit: 30, price: '400000.00' },
  ]
  const subscription = {
    plan: results[1], status, start_date: '2026-12-01T09:00:00Z',
    end_date: '2027-03-01T09:00:00Z', days_remaining: 82,
  }
  return { results, subscription, has_subscription: status !== 'none' }
}

export default function Subscriptions() {
  const { isAuthenticated, loading, user } = useAuth()
  const [params] = useSearchParams()
  const status = params.get('preview')
  const sample = import.meta.env.DEV && ['active', 'expired', 'canceled', 'none'].includes(status)
    ? previewData(status) : null
  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-8 px-4 py-6 text-slate-900 dark:text-slate-100 sm:px-8">
      <h1 className="text-2xl font-black sm:text-3xl">طرح‌ها و وضعیت اشتراک</h1>
      {sample && <p role="status" className="font-bold text-amber-900 dark:text-amber-200">پیش‌نمایش با دادهٔ آزمایشی</p>}
      <section className="glass-card p-6 sm:p-8">
        <h2 className="mb-4 text-lg font-bold">اشتراک من</h2>
        {sample ? <SubscriptionStatus data={sample} /> : loading ? (
          <LoadingDots label="در حال بررسی حساب…" />
        ) : isAuthenticated ? (
          <SubscriptionSection key={user?.id} path="/subscriptions/me/">
            {data => <SubscriptionStatus data={data} />}
          </SubscriptionSection>
        ) : (
          <Link to="/login" state={{ from: '/subscriptions' }} className="glass-btn-primary inline-flex px-4 py-3">ورود برای مشاهدهٔ اشتراک</Link>
        )}
      </section>
      <section>
        <h2 className="mb-4 text-xl font-bold">طرح‌های اشتراک</h2>
        {sample ? <Plans data={sample} /> : (
          <SubscriptionSection path="/subscription-plans/">
            {data => <Plans data={data} />}
          </SubscriptionSection>
        )}
      </section>
    </div>
  )
}
