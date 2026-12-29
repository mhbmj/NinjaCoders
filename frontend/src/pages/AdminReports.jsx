import FeedbackPanel from '../components/FeedbackPanel'
import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpenCheck, ChevronLeft, ChevronRight, Download, Eye, Library, Users } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import LoadingDots from '../components/LoadingDots'
import PersianDateTime from '../components/PersianDateTime'
import GlassSelect from '../components/GlassSelect'
import './AdminReports.css'

const number = value => Number.isFinite(value) ? value.toLocaleString('fa-IR') : '—'
const metrics = [
  ['page_views', 'بازدید', Eye], ['reading_starts', 'شروع مطالعه', BookOpenCheck],
  ['successful_downloads', 'دانلود موفق', Download],
]
const formatDate = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' })
const day = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium' })
const tehranDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' })
const calendarDay = new Intl.DateTimeFormat('sv-SE')

// The picker uses local calendar dates. Keep the date intact across time zones.
const asLocalDay = iso => new Date(iso + 'T12:00:00')
const todayInTehran = () => asLocalDay(tehranDay.format(new Date()))
const actions = new Map([
  ['resource.published', 'انتشار منبع'], ['resource.archived', 'بایگانی منبع'],
  ['resource.access_policy_changed', 'تغییر سیاست دسترسی'], ['permission.grant', 'اعطای مجوز'],
  ['permission.revoke', 'لغو مجوز'],
])

function recent(days) {
  const today = tehranDay.format(new Date())
  const start = new Date(today + 'T00:00:00Z')
  start.setUTCDate(start.getUTCDate() - days + 1)
  return { date_from: start.toISOString().slice(0, 10), date_to: today }
}

function ActorField({ value, onChange }) {
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!query || value) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { data } = await axiosClient.get('/admin/users/', {
          params: { search: query }, signal: controller.signal, inlineFeedback: true,
        })
        if (!controller.signal.aborted) setPeople((data.results ?? data).slice(0, 6))
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }, 300)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [query, value])

  return <div className="relative min-w-0">
    <label>عامل عملیات
      <input className="glass-field" placeholder="نام کاربری" value={query} autoComplete="off"
        onChange={event => { setQuery(event.target.value); setPeople(null); setError(false); onChange('', Boolean(event.target.value)) }} />
    </label>
    {error && <span role="alert">جست‌وجوی کاربر ممکن نشد.</span>}
    {query && !value && <div className="report-actors">
      {!people?.length && !error && <small role="status">{people ? 'کاربری پیدا نشد.' : 'در حال جست‌وجو…'}</small>}
      {people?.map(person => <button type="button" className="glass-btn-secondary" key={person.id}
        onClick={() => { setQuery(person.username); onChange(person.id, false) }}>{person.username}</button>)}
    </div>}
  </div>
}

function Filters({ audit, initial, apply, busy, errors }) {
  const [draft, setDraft] = useState(initial)
  const [period, setPeriod] = useState(30)
  const [actorQuery, setActorQuery] = useState(false)
  const reversed = draft.date_to < draft.date_from
  const change = (key, value) => setDraft(prev => ({ ...prev, [key]: value }))
  return <form className="glass-card report-filters" onSubmit={event => {
    event.preventDefault()
    if (!reversed && !busy && !actorQuery) apply(draft)
  }}>
    <div className="report-period">
      {[1, 7, 30].map(days => <button key={days} type="button" aria-pressed={period === days}
        onClick={() => { setPeriod(days); setDraft({ ...draft, ...recent(days) }) }}>
        {days === 1 ? 'امروز' : number(days) + ' روز اخیر'}
      </button>)}
    </div>
    <div className={audit ? 'report-inputs report-audit-inputs' : 'report-inputs'}>
      {['date_from', 'date_to'].map(key => (
        <PersianDateTime key={key} dateOnly required
          label={key === 'date_from' ? 'تاریخ شروع' : 'تاریخ پایان'}
          value={asLocalDay(draft[key])} getToday={todayInTehran}
          error={key === 'date_to' && reversed ? 'تاریخ پایان قبل از شروع است.' : errors?.[key]?.[0]}
          onChange={date => { change(key, calendarDay.format(date)); setPeriod(0) }} />
      ))}
      {audit && <>
        <ActorField value={draft.actor_id} onChange={(id, pending) => { setActorQuery(pending); change('actor_id', id || undefined) }} />
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="report-action">نوع عملیات</label>
          <GlassSelect id="report-action" maxLength={50} clearLabel="همه" value={draft.action_type}
            aria-describedby={errors?.action_type?.[0] ? 'report-action-error' : undefined}
            customLabel="استفاده از کد" placeholder="نوع عملیات" aria-invalid={Boolean(errors?.action_type?.[0])}
            options={[...actions].map(([value, label]) => ({ value, label }))}
            onSelect={key => change('action_type', key || undefined)} />
          {errors?.action_type?.[0] && <small id="report-action-error" role="alert">{errors.action_type[0]}</small>}
        </div>
      </>}
      <button className="glass-btn-primary" disabled={reversed || busy || actorQuery}>اعمال فیلتر</button>
    </div>
  </form>
}

function Summary({ current, period }) {
  return <section aria-label="آمار کتابخانه" className="report-summary">
    <div className="report-inventory">
      <div><Users size={20} />کل کاربران<strong>{number(current.users_total)}</strong>
        <small>{number(current.users_active)} کاربر فعال</small></div>
      <div><Library size={20} />کل منابع<strong>{number(current.resources_total)}</strong>
        <small>{number(current.by_status?.published)} عنوان منتشرشده</small></div>
    </div>
    <div className="glass-card report-metrics">
      {metrics.map(([key, title, Icon]) => <div key={key}>
        <Icon size={20} aria-hidden="true" /><span>{title}</span><strong>{number(period[key])}</strong>
      </div>)}
    </div>
  </section>
}

function Popular({ rows, ordering, sort, page }) {
  const sortBy = ordering.slice(1)
  const maximum = Math.max(1, ...rows.map(row => row[sortBy]))
  return <>
    <div className="report-title">
      <h2>منابع پرمراجعه</h2>
      <div className="w-full min-w-0 sm:w-60">
        <GlassSelect id="report-sort" aria-label="مرتب‌سازی منابع" value={ordering} searchable={false}
          options={metrics.map(([key, label]) => ({ value: '-' + key, label: 'بیشترین ' + label }))} onSelect={sort} />
      </div>
    </div>
    {rows.map((row, i) => <div className="report-row" key={row.resource_id}>
      <div className="report-book">
        <span className="report-rank">{number((page - 1) * 10 + i + 1)}</span>
        <div className="min-w-0 flex-1">
          <bdi>{row.title || 'منبع بدون عنوان'}</bdi>
          <div className="report-track" aria-hidden="true"><div style={{ width: row[sortBy] * 100 / maximum + '%' }} /></div>
        </div>
      </div>
      <dl>{metrics.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{number(row[key])}</dd></div>)}</dl>
    </div>)}
  </>
}

function Audit({ rows }) {
  return <>
    <h2>رویدادهای ثبت‌شده</h2>
    {rows.map(row => <div className="report-row" key={row.id}>
      <div className="min-w-0">
        <bdi title={row.action_type}>{actions.get(row.action_type) || row.action_type}</bdi>
        <time className="block text-xs font-normal" dateTime={row.created_at}>{formatDate.format(new Date(row.created_at))}</time>
      </div>
      <dl>
        <div><dt>عامل</dt><dd>{number(row.actor_id)}</dd></div>
        <div><dt>هدف</dt><dd><bdi>{row.target_entity === 'digital_resources' ? 'منبع' : row.target_entity} · {number(row.target_id)}</bdi></dd></div>
        <div><dt>نتیجه</dt><dd>{row.result === 'success' ? 'موفق' : row.result === 'failure' ? 'ناموفق' : row.result}</dd></div>
      </dl>
    </div>)}
  </>
}

export default function AdminReports({ audit }) {
  const [filters, setFilters] = useState(() => recent(30))
  const [page, setPage] = useState(1)
  const [ordering, setOrdering] = useState('-page_views')
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const busy = !result

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal, inlineFeedback: true }
    const params = { ...filters, page, page_size: 10, ordering: audit ? '-created_at' : ordering }
    Promise.all([
      axiosClient.get(audit ? '/admin/audit-logs/' : '/admin/reports/popular-resources/', { ...options, params }),
      audit ? null : axiosClient.get('/admin/reports/summary/', { ...options, params: filters }),
    ]).then(([list, summary]) => {
      if (controller.signal.aborted) return
      if (!Array.isArray(list.data.results) || (!audit && (!summary.data.current || !summary.data.period))) {
        throw new Error('Invalid report')
      }
      setResult({ list: list.data, summary: summary?.data })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error: error.response?.status || true, fields: error.response?.data?.errors })
    })
    return () => controller.abort()
  }, [audit, filters, ordering, page, attempt])

  return <div className="reports">
    <div className="report-title">
      <h1>{audit ? 'تاریخچه عملیات' : 'گزارش‌های مدیریتی'}</h1>
      <Link to={audit ? '/dashboard/reports' : '/dashboard/audit-logs'} className="report-link">
        {audit ? 'آمار کتابخانه' : 'تاریخچه عملیات'} <ChevronLeft size={17} />
      </Link>
    </div>
    <Filters audit={audit} initial={filters} busy={busy} errors={result?.fields}
      apply={next => { setResult(null); setFilters({ ...next }); setPage(1) }} />
    {busy ? <LoadingDots label="در حال دریافت گزارش…" /> : result.error ? (
      <FeedbackPanel kind={result.error === 403 ? 'forbidden' : 'error'}
        message={result.error === 403 ? 'اجازه مشاهده این گزارش را ندارید.' : result.error === 400
          ? 'فیلترهای گزارش را بررسی کنید.' : 'دریافت گزارش ممکن نشد.'}
        onRetry={result.error === 400 ? undefined : () => { setResult(null); setPage(1); setAttempt(n => n + 1) }} />
    ) : <>
      <p className="text-sm leading-7">از {day.format(new Date(filters.date_from))} تا {day.format(new Date(filters.date_to))} به وقت تهران</p>
      {!audit && <Summary {...result.summary} />}
      <section className="glass-card report-list">
        {audit ? <Audit rows={result.list.results} /> : <Popular rows={result.list.results} page={page}
          ordering={ordering} sort={value => { setResult(null); setOrdering(value); setPage(1) }} />}
        {!result.list.results.length && <FeedbackPanel message="در این بازه موردی پیدا نشد." />}
        {(page > 1 || result.list.next) && <nav aria-label="صفحه‌بندی گزارش">
          <button className="glass-btn-secondary" disabled={page === 1} onClick={() => { setResult(null); setPage(page - 1) }}><ChevronRight size={16}/>قبلی</button>
          <span>صفحه {number(page)}</span>
          <button className="glass-btn-secondary" disabled={!result.list.next} onClick={() => { setResult(null); setPage(page + 1) }}>بعدی<ChevronLeft size={16}/></button>
        </nav>}
      </section>
    </>}
  </div>
}
