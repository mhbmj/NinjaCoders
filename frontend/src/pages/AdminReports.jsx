import FeedbackPanel from '../components/FeedbackPanel'
import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpenCheck, CalendarRange, ChevronLeft, ChevronRight, Clock3, Download, Eye, Library, TrendingUp, Users } from 'lucide-react'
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
  ['resource.published', 'انتشار منبع'], ['resource.archived', 'بایگانی منبع'], ['resource.deleted', 'حذف دائمی منبع'],
  ['resource.file_replaced', 'جایگزینی فایل منبع'],
  ['resource.cleanup_failed', 'خطا در پاک‌سازی فایل'],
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
  return <form className={audit ? 'glass-card report-filters' : 'glass-card report-filters report-toolbar'} onSubmit={event => {
    event.preventDefault()
    if (!reversed && !busy && !actorQuery) apply(draft)
  }}>
    <div>
      {!audit && <span className="report-shortcut-label">انتخاب سریع</span>}
      <div className="report-period" role="group" aria-label="انتخاب سریع بازه">
        {[1, 7, 30].map(days => <button key={days} type="button" aria-pressed={period === days}
          onClick={() => { setPeriod(days); setDraft({ ...draft, ...recent(days) }) }}>
          {days === 1 ? 'امروز' : number(days) + ' روز اخیر'}
        </button>)}
      </div>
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
      <h2>وضعیت فعلی کتابخانه</h2>
      <div>
        <Users size={22} aria-hidden="true" />
        <span>کل کاربران</span><strong>{number(current.users_total)}</strong>
        <small>{number(current.users_active)} کاربر فعال</small>
      </div>
      <div>
        <Library size={22} aria-hidden="true" />
        <span>کل منابع</span><strong>{number(current.resources_total)}</strong>
        <small>{number(current.by_status?.published)} عنوان منتشرشده</small>
      </div>
    </div>
    <div className="glass-card report-metrics">
      <h2>فعالیت در بازهٔ انتخابی</h2>
      {metrics.map(([key, title, Icon]) => <div key={key} className={'report-metric report-' + key}>
        <Icon size={22} aria-hidden="true" /><span>{title}</span><strong>{number(period[key])}</strong>
      </div>)}
      <p className="report-details">
        <span>{number(period.users_registered)} ثبت‌نام جدید</span>
        <span>{number(period.resources_created)} منبع جدید</span>
        <span>{number(period.unique_authenticated_visitors)} بازدیدکنندهٔ یکتای واردشده</span>
      </p>
    </div>
  </section>
}

function Popular({ rows, ordering, sort, page }) {
  const sortBy = ordering.slice(1)
  const maximum = Math.max(1, ...rows.map(row => row[sortBy]))
  return <>
    <div className="report-title report-popular-title">
      <h2 id="popular-heading"><TrendingUp size={21} aria-hidden="true" />پرطرفدار</h2>
      <div className="report-sort">
        <GlassSelect id="report-sort" aria-label="مرتب‌سازی منابع" value={ordering} searchable={false}
          options={metrics.map(([key, label]) => ({ value: '-' + key, label: 'بیشترین ' + label }))} onSelect={sort} />
      </div>
    </div>
    {rows.length > 0 && <table className="report-ranking" aria-labelledby="popular-heading">
      <thead><tr>
        <th scope="col">رتبه و عنوان منبع</th>
        {metrics.map(([key, label]) => <th key={key} scope="col"
          aria-sort={sortBy === key ? 'descending' : undefined}>{label}</th>)}
      </tr></thead>
      <tbody>{rows.map((row, i) => <tr key={row.resource_id}>
        <th scope="row">
          <div className="report-book">
            <span className="report-rank">{number((page - 1) * 10 + i + 1)}</span>
            <div className="min-w-0 flex-1">
              <bdi>{row.title || 'منبع بدون عنوان'}</bdi>
              <div className="report-track" aria-hidden="true"><div style={{ width: row[sortBy] * 100 / maximum + '%' }} /></div>
            </div>
          </div>
        </th>
        {metrics.map(([key, label]) => <td key={key} className={sortBy === key ? 'report-sorted' : undefined}>
          <span aria-hidden="true">{label}</span>{number(row[key])}
        </td>)}
      </tr>)}</tbody>
    </table>}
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
        <div><dt>عامل</dt><dd className="break-all">
          {row.actor_username && <bdi>{row.actor_username} · </bdi>}{number(row.actor_id)}
        </dd></div>
        {row.previous_version != null && <div><dt>نسخهٔ قبلی</dt><dd>{number(row.previous_version)}</dd></div>}
        <div><dt>هدف</dt><dd><bdi>{row.target_entity === 'digital_resources' ? 'منبع' : row.target_entity} · {number(row.target_id)}</bdi></dd></div>
        <div><dt>نتیجه</dt><dd>{row.result === 'success' ? 'موفق' : row.result === 'failure' ? 'ناموفق' : row.result}</dd></div>
      </dl>
    </div>)}
  </>
}

const summaryPath = '/admin/reports/summary/'

function validSummary(data) {
  const { current, period } = data ?? {}
  return [current?.users_total, current?.resources_total, ...metrics.map(([key]) => period?.[key])]
    .every(value => Number.isSafeInteger(value) && value >= 0)
}

// Keep summary counts independent of the ranking's sort, page and network errors.
function useReport(path, params) {
  const [response, setResponse] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const { signal } = controller
    axiosClient.get(path, { params, signal, inlineFeedback: true }).then(({ data }) => {
      if (signal.aborted) return
      if (path === summaryPath ? !validSummary(data) : !Array.isArray(data?.results)) {
        throw new Error('Invalid report')
      }
      setResponse({ path, params, attempt, data })
    }).catch(error => {
      if (!signal.aborted) setResponse({
        path, params, attempt, error: error.response?.status || true, fields: error.response?.data?.errors,
      })
    })
    return () => controller.abort()
  }, [path, params, attempt])
  const ready = response?.path === path && response.params === params && response.attempt === attempt
  return { ...(ready ? response : {}), loading: Boolean(path && !ready), retry: () => setAttempt(n => n + 1) }
}

export default function AdminReports({ audit }) {
  // Reset the report and its draft filters when navigating to/from the audit log.
  return <ReportPage key={audit ? 'audit' : 'reports'} audit={audit} />
}

function ReportPage({ audit }) {
  const [filters, setFilters] = useState(() => recent(30))
  const [page, setPage] = useState(1)
  const [ordering, setOrdering] = useState('-page_views')
  const params = useMemo(() => ({
    ...filters, page, page_size: 10, ordering: audit ? '-created_at' : ordering,
  }), [filters, page, audit, ordering])
  const list = useReport(audit ? '/admin/audit-logs/' : '/admin/reports/popular-resources/', params)
  const summary = useReport(audit ? null : summaryPath, filters)
  const denied = [list.error, summary.error].includes(403)
  const invalid = [list.error, summary.error].includes(400)
  const retryList = () => page > 1 && list.error === 404 ? setPage(1) : list.retry()

  return <div className="reports">
    <div className="report-title">
      <h1>{audit ? 'تاریخچه عملیات' : 'گزارش‌های مدیریتی'}</h1>
      <Link to={audit ? '/dashboard/reports' : '/dashboard/audit-logs'} className="report-link">
        {audit ? 'آمار کتابخانه' : 'تاریخچه عملیات'} <ChevronLeft size={17} />
      </Link>
    </div>
    <Filters audit={audit} initial={filters} busy={list.loading || summary.loading} errors={list.fields ?? summary.fields}
      apply={next => { setFilters({ ...next }); setPage(1) }} />
    {denied ? <FeedbackPanel kind="forbidden" message="اجازه مشاهده این گزارش را ندارید." />
      : invalid ? <FeedbackPanel kind="error" message="فیلترهای گزارش را بررسی کنید." />
      : <>
        <div className="report-period-info">
          <p><CalendarRange size={17} aria-hidden="true" />از {day.format(new Date(filters.date_from))} تا {day.format(new Date(filters.date_to))} به وقت تهران</p>
          {summary.data?.generated_at && <time dateTime={summary.data.generated_at}>
            <Clock3 size={15} aria-hidden="true" />
            زمان تهیه گزارش · {formatDate.format(new Date(summary.data.generated_at))}
          </time>}
        </div>
        {(summary.loading || list.loading) && <LoadingDots label="در حال دریافت گزارش…" />}
        {summary.error && <FeedbackPanel kind="error" message="دریافت آمار کتابخانه ممکن نشد." onRetry={summary.retry} />}
        {summary.data && <Summary {...summary.data} />}
        {list.error && <FeedbackPanel kind="error" message={audit ? 'دریافت تاریخچه ممکن نشد.' : 'دریافت فهرست پرطرفدار ممکن نشد.'} onRetry={retryList} />}
        {list.data && <section className="glass-card report-list">
          {audit ? <Audit rows={list.data.results} /> : <Popular rows={list.data.results} page={page}
            ordering={ordering} sort={value => { setOrdering(value); setPage(1) }} />}
          {!list.data.results.length && <FeedbackPanel message="در این بازه موردی پیدا نشد." />}
          {(page > 1 || list.data.next) && <nav aria-label="صفحه‌بندی گزارش">
            <button className="glass-btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronRight size={16}/>قبلی</button>
            <span>صفحه {number(page)}</span>
            <button className="glass-btn-secondary" disabled={!list.data.next} onClick={() => setPage(page + 1)}>بعدی<ChevronLeft size={16}/></button>
          </nav>}
        </section>}
      </>}
  </div>
}
