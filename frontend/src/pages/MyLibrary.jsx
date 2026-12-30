import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, BookOpenCheck, CalendarClock, ChevronDown, ChevronLeft, ChevronRight, CreditCard, Download, Library as LibraryIcon } from 'lucide-react'
import client from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'
import FeedbackPanel from '../components/FeedbackPanel'
import LoadingDots from '../components/LoadingDots'
import ShelfSearch from '../components/ShelfSearch'
import ReadingNook from '../components/ReadingNook'
import ResourceCover from '../components/ResourceCover'
import { DownloadButton } from '../components/ResourceAccess'
import { toPersianDigits as fa } from '../utils/digits'

const filters = [
  ['all', 'همه کتاب‌ها', LibraryIcon, 'bg-indigo-100 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200'],
  ['online_read', 'مطالعه آنلاین', BookOpenCheck, 'bg-teal-100 text-teal-800 dark:bg-teal-400/15 dark:text-teal-200'],
  ['download', 'قابل دانلود', Download, 'bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200'],
]
const planStates = { expired: 'منقضی شده', disabled: 'طرح غیرفعال', canceled: 'لغو شده', scheduled: 'در انتظار شروع' }
const date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' })
const clock = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tehran' })
const operations = { view_metadata: 'مشاهده مشخصات', preview: 'پیش‌نمایش', online_read: 'مطالعه آنلاین', download: 'دانلود' }
const sources = { direct: 'مستقیم', group: 'گروهی', subscription: 'اشتراک' }

function grantLabel(book) {
  const types = new Set(book.grants?.map(grant => grant.source))
  if (types.size > 1) return 'چند نوع دسترسی'
  if (types.has('group')) return 'مجوز گروهی'
  return book.via_plan ? 'اشتراکی' : 'مجوز اختصاصی'
}

function GrantTime({ value }) {
  const moment = new Date(value)
  return <time dateTime={value}>{date.format(moment)}، ساعت {clock.format(moment)}</time>
}

function GrantDetails({ grants }) {
  if (!grants?.length) return null
  const deadlines = grants.filter(grant => grant.end_date).map(grant => Date.parse(grant.end_date))
  const first = deadlines.length ? Math.min(...deadlines) : null
  const different = grants.some(grant => !grant.end_date || Date.parse(grant.end_date) !== first)
  return <details className="group mt-4 rounded-xl bg-slate-50 text-xs text-slate-700 dark:bg-white/5 dark:text-slate-200">
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 font-semibold leading-6 hover:text-indigo-700 dark:hover:text-cyan-200 [&::-webkit-details-marker]:hidden">
      <CalendarClock size={17} aria-hidden="true" className="shrink-0 text-indigo-600 dark:text-cyan-300" />
      <span>{first == null ? 'بدون تاریخ انقضا' : (different ? 'نزدیک‌ترین انقضا · ' : 'اعتبار تا ') + date.format(first)}</span>
      <ChevronDown size={16} aria-hidden="true" className="ms-auto shrink-0 transition-transform group-open:rotate-180" />
    </summary>
    <ul className="px-3">
      {grants.map((grant, index) => <li key={index} className="border-t border-slate-200 py-3 leading-6 dark:border-white/10">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <strong className="text-slate-900 dark:text-white">{grant.operations.map(key => operations[key]).join(' و ')}</strong>
          <span className="text-indigo-700 dark:text-cyan-200">
            {sources[grant.source]}{grant.scope === 'collection' && grant.source !== 'subscription' && ' · مجموعه'}
          </span>
        </div>
        <p>از <GrantTime value={grant.start_date} /></p>
        <p>{grant.end_date ? <>تا <GrantTime value={grant.end_date} /></> : 'بدون تاریخ انقضا'}</p>
      </li>)}
    </ul>
    <p className="px-3 pb-3 text-slate-500 dark:text-slate-400">زمان‌ها به وقت تهران هستند.</p>
  </details>
}

function Welcome({ user }) {
  const name = user.first_name || user.username
  return <header className="relative flex min-h-36 items-center overflow-hidden bg-gradient-to-l from-[#222447] via-[#303763] to-[#192c48] px-5 py-7 text-white sm:min-h-52 sm:px-10 xl:min-h-56 xl:px-12">
    <div className="absolute -left-2 bottom-0 w-[52%] max-w-[28rem] sm:left-[2%] xl:left-[4%]">
      <ReadingNook />
    </div>
    <div className="relative w-[54%] sm:w-[48%]">
      <h1 className="flex items-center gap-2 text-sm font-bold text-amber-100 sm:text-lg">
        <span className="h-px w-5 bg-amber-200/70 sm:w-8" aria-hidden="true" />کتابخانه من
      </h1>
      <p className="mt-2 text-2xl font-black leading-relaxed [overflow-wrap:anywhere] sm:mt-3 sm:text-4xl sm:leading-relaxed xl:text-[2.6rem]">سلام، <bdi>{name}</bdi></p>
    </div>
  </header>
}

const tile = 'flex min-w-0 items-center rounded-2xl border border-transparent py-3 transition-colors hover:bg-slate-50 dark:hover:bg-white/5 sm:gap-2'
const iconBox = 'grid size-12 shrink-0 place-items-center rounded-2xl sm:size-14'
const iconSize = 'size-7 sm:size-8'
const caption = 'text-xs font-semibold text-slate-600 dark:text-slate-300 sm:text-sm'

function Summary({ data, access, onFilter }) {
  const plan = data.subscription
  const active = plan?.status === 'active'
  const validity = active ? 'تا ' + date.format(new Date(plan.end_date))
    : plan?.status === 'scheduled' ? 'از ' + date.format(new Date(plan.start_date)) : ''
  return <div className="grid grid-cols-3 gap-1 bg-white p-2 dark:bg-slate-900 sm:grid-cols-4 sm:gap-2 sm:p-4">
    {filters.map(([key, title, Icon, color]) => <button key={key} type="button" aria-pressed={access === key}
      onClick={() => onFilter(key)} aria-controls="my-books"
      className={tile + ' flex-col justify-center gap-1.5 aria-pressed:border-indigo-200 aria-pressed:bg-indigo-50/80 dark:aria-pressed:border-cyan-300/30 dark:aria-pressed:bg-cyan-300/10'}>
      <span className={iconBox + ' ' + color}><Icon className={iconSize} aria-hidden="true" /></span>
      <span className="text-xl font-black leading-7 sm:text-2xl">{fa(data.counts[key])}</span>
      <span className={caption}>{title}</span>
    </button>)}
    <Link to="/subscriptions" title={validity || undefined}
      className={tile + ' col-span-3 flex-row justify-start gap-3 px-2 sm:col-span-1 sm:flex-col sm:justify-center sm:text-center'}>
      <span className={iconBox + ' bg-violet-100 text-violet-800 dark:bg-violet-400/15 dark:text-violet-200'}>
        <CreditCard className={iconSize} aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-col gap-1 sm:items-center sm:gap-2">
        {active ? <span className="flex items-baseline gap-1 text-sm font-bold">
          <strong className="text-xl font-black sm:text-2xl">{fa(plan.days_remaining)}</strong> روز مانده
        </span> : <span className="text-sm font-bold leading-7 sm:leading-8">{planStates[plan?.status] || 'مشاهده طرح‌ها'}</span>}
        <span className={caption + ' max-w-full truncate'}>{plan?.title || 'بدون اشتراک فعال'}</span>
      </span>
      {validity && <span className="hidden text-xs text-slate-600 dark:text-slate-300 min-[390px]:block sm:sr-only">{validity}</span>}
      <ChevronLeft size={17} className="ms-auto shrink-0 sm:hidden" aria-hidden="true" />
    </Link>
  </div>
}

const covers = ['bg-[#265962]', 'bg-[#934431]', 'bg-[#494376]', 'bg-[#26446e]', 'bg-[#6b364f]']

function BookCard({ book }) {
  const { search: libraryQuery } = useLocation()
  const details = '/resources/' + book.id
  const linkStyle = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition-colors'
  return <article className="flex min-w-0 flex-col justify-between rounded-2xl border border-stone-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:border-white/10 dark:bg-slate-900 sm:p-5">
    <Link to={details} state={{ libraryQuery }} className="group flex min-w-0 gap-4 rounded-lg">
      <div className="relative h-32 w-[5.5rem] shrink-0 transition-transform motion-safe:group-hover:-translate-y-1">
        <ResourceCover src={book.cover_image} alt="" className="size-full rounded-sm object-contain drop-shadow-md" fallback={
          <div aria-hidden="true" className={`relative flex size-full flex-col items-center justify-center gap-3 overflow-hidden rounded-sm border-l-4 border-black/15 px-2 text-center text-[#fff1cb] shadow-md ${covers[book.id % covers.length]}`}>
            <span className="absolute inset-1.5 border border-amber-100/35" />
            <BookOpen size={19} strokeWidth={1.4} />
            <span className="line-clamp-3 text-xs font-bold leading-5 [overflow-wrap:anywhere]">{book.title}</span>
            <span className="h-px w-6 bg-amber-100/60" />
          </div>
        } />
      </div>
      <div className="flex min-w-0 grow flex-col">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="rounded-md bg-stone-100 px-1.5 py-1 text-[11px] font-bold dark:bg-white/10">{book.file_type.toUpperCase()}</span>
          {grantLabel(book)}
        </div>
        <h3 className="mt-2 line-clamp-2 font-extrabold leading-7 [overflow-wrap:anywhere] group-hover:text-indigo-700 dark:group-hover:text-cyan-200"><bdi>{book.title}</bdi></h3>
        <p className="mt-1 truncate text-sm leading-6 text-slate-600 dark:text-slate-300">{book.authors.join('، ') || 'نویسنده نامشخص'}</p>
      </div>
    </Link>
    <GrantDetails grants={book.grants} />
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {!book.file_available ? <span className="flex min-h-11 items-center text-sm text-slate-600 dark:text-slate-300">فایل فعلاً در دسترس نیست.</span> : <>
        {book.online_read && <Link to={details + '/read'} state={{ libraryQuery, title: book.title }} className={linkStyle + ' grow bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:bg-cyan-300/10 dark:text-cyan-200 dark:hover:bg-cyan-300/20'}>
          <BookOpen size={17} aria-hidden="true" />مطالعه آنلاین
        </Link>}
        {book.download && <DownloadButton resource={book} className={linkStyle + ' grow border border-slate-200 text-slate-700 hover:bg-stone-50 dark:border-white/15 dark:text-slate-100 dark:hover:bg-white/5'}>
          <Download size={17} aria-hidden="true" />دانلود
        </DownloadButton>}
      </>}
    </div>
  </article>
}

function Library({ user }) {
  const [params, setParams] = useSearchParams()
  const term = params.get('search')?.slice(0, 255) || ''
  const access = filters.find(([key]) => params.get('access') === key)?.[0] || 'all'
  const page = Math.max(1, Math.min(2147483647, parseInt(params.get('page'), 10) || 1))
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState({})
  const shelf = useRef(null)
  const key = JSON.stringify([term, access, page, retry])
  const data = result.data
  const loading = key !== result.key

  useEffect(() => {
    function revalidate() {
      if (document.visibilityState === 'visible') setRetry(n => n + 1)
    }
    document.addEventListener('visibilitychange', revalidate)
    return () => document.removeEventListener('visibilitychange', revalidate)
  }, [])

  useEffect(() => {
    if (loading || !data?.server_time) return
    // Measure against server time so a device clock skew cannot extend the displayed access.
    const deadlines = data.results.flatMap(book => (book.grants || []).map(grant => grant.end_date))
    if (data.subscription?.status === 'active') deadlines.push(data.subscription.end_date)
    if (data.subscription?.status === 'scheduled') deadlines.push(data.subscription.start_date)
    const next = Math.min(...deadlines.filter(Boolean).map(value => Date.parse(value)))
    if (!Number.isFinite(next)) return
    const delay = Math.max(1000, next - Date.parse(data.server_time) + 250)
    const timer = setTimeout(() => setRetry(n => n + 1), Math.min(delay, 2147483647))
    return () => clearTimeout(timer)
  }, [data, loading])

  useEffect(() => {
    const controller = new AbortController()
    client.get('/auth/me/library/', {
      params: { search: term, access, page }, signal: controller.signal, inlineFeedback: true,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ key, data })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, error: true })
    })
    return () => controller.abort()
  }, [term, access, page, key])

  function navigate(filter, search, number = 1) {
    const next = new URLSearchParams()
    if (filter !== 'all') next.set('access', filter)
    if (search) next.set('search', search)
    if (number > 1) next.set('page', number)
    setParams(next)
  }

  function turnPage(number) {
    navigate(access, term, number)
    shelf.current?.focus({ preventScroll: true })
    shelf.current?.scrollIntoView?.({ block: 'start' })
  }

  return <div>
    <div className="overflow-hidden rounded-3xl border border-stone-200 shadow-sm dark:border-white/10">
      <Welcome user={user} />
      {data && <Summary data={data} access={access} onFilter={filter => navigate(filter, term)} />}
    </div>
    <section ref={shelf} tabIndex={-1} id="my-books" aria-labelledby="shelf-title" className="mt-7 scroll-mt-28 outline-none sm:mt-10">
      <div className="mb-5 flex flex-wrap items-center justify-start gap-3 sm:gap-6">
        <h2 id="shelf-title" className="flex items-center gap-2 text-xl font-black sm:text-2xl">
          <LibraryIcon size={23} className="text-indigo-700 dark:text-cyan-300" aria-hidden="true" />قفسه کتاب‌ها
        </h2>
        {(data?.counts.all > 0 || term) && <ShelfSearch key={term} term={term} onSearch={search => navigate(access, search)} />}
      </div>
      {loading ? <LoadingDots label="در حال دریافت کتاب‌ها…" /> : result.error ?
        <FeedbackPanel kind="error" message="دریافت کتابخانه ممکن نشد." onRetry={() => setRetry(n => n + 1)} /> :
        !data.counts.all ? <FeedbackPanel message="قفسه‌ات هنوز خالی است." detail="کتاب‌هایی که برایشان مجوز مطالعه یا دانلود دریافت می‌کنی و کتاب‌های اشتراکت اینجا نمایش داده می‌شوند.">
          <Link className="glass-btn-primary" to="/resources">گشت‌وگذار در کاتالوگ<ArrowLeft size={17} /></Link>
        </FeedbackPanel> :
          !data.results.length ? <FeedbackPanel message="کتابی با این شرایط پیدا نشد.">
            <button type="button" className="glass-btn-secondary" onClick={() => navigate('all', '')}>نمایش همه کتاب‌ها</button>
          </FeedbackPanel> :
            <>
              <div className="grid items-start gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3">
                {data.results.map(book => <BookCard key={book.id} book={book} />)}
              </div>
              {data.pages > 1 && <nav aria-label="صفحه‌بندی کتابخانه" className="mt-7 flex items-center justify-center gap-5">
                <button type="button" className="glass-btn-secondary" disabled={data.page <= 1} onClick={() => turnPage(data.page - 1)} aria-label="صفحه قبلی"><ChevronRight size={18} /></button>
                <span aria-live="polite" className="text-sm font-bold">{fa(data.page)} از {fa(data.pages)}</span>
                <button type="button" className="glass-btn-secondary" disabled={data.page >= data.pages} onClick={() => turnPage(data.page + 1)} aria-label="صفحه بعدی"><ChevronLeft size={18} /></button>
              </nav>}
            </>}
    </section>
  </div>
}

export default function MyLibrary() {
  const { user } = useAuth()
  return <Library key={user.id} user={user} />
}
