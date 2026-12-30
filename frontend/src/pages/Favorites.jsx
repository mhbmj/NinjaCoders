import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, Heart, Library } from 'lucide-react'
import client from '../api/axiosClient'
import FeedbackPanel from '../components/FeedbackPanel'
import LoadingDots from '../components/LoadingDots'
import ResourceGrid from '../components/ResourceGrid'
import ShelfSearch from '../components/ShelfSearch'
import { useAuth } from '../context/AuthContext'
import { toPersianDigits as fa } from '../utils/digits'

function FavoriteHeader({ count, filtered }) {
  return <header className="relative flex min-h-32 items-center overflow-hidden rounded-3xl border border-rose-100 bg-gradient-to-l from-[#fff4ee] to-[#f6e2eb] px-5 py-6 dark:border-white/10 dark:from-[#302436] dark:to-[#422c48] sm:min-h-40 sm:px-9">
    <div className="relative z-10">
      <h1 className="text-xl font-black sm:text-3xl">علاقه‌مندی‌ها</h1>
      {count != null && <p className="mt-2 text-sm text-slate-600 dark:text-rose-100" aria-live="polite">
        {fa(count)} {filtered ? 'نتیجه برای جست‌وجو' : 'کتاب ذخیره‌شده'}
      </p>}
    </div>
    <svg aria-hidden="true" viewBox="0 0 240 160" fill="none" className="absolute left-1 top-0 h-full w-[40%] max-w-60 sm:left-7">
      <circle cx="118" cy="85" r="68" className="fill-white/50 dark:fill-white/5" />
      <ellipse cx="121" cy="139" rx="97" ry="6" fill="#6d365a" opacity=".14" />
      <path d="M37 114h161q20 13 0 25H37z" fill="#3f477d" />
      <path d="M37 118h111q15 9 0 17H37q5-9 0-17" fill="#fff4d8" />
      <path d="M177 118v17m7-17v17" stroke="#f8c285" strokeWidth="3" />
      <path d="M194 87H57a14 14 0 0 0 0 28h137z" fill="#37887e" />
      <path d="M194 91H96a10 10 0 0 0 0 20h98q-6-10 0-20" fill="#ffebce" />
      <path d="M63 93v16m7-16v16" stroke="#ffdfa1" strokeWidth="3" />
      <path d="M106 99h75m-77 5h76" stroke="#e1ba91" />
      <path d="M153 98h16v29l-8-6-8 6Z" fill="#e45972" />
      <g transform="rotate(-9 115 56)">
        <path d="M111 82C101 73 70 55 70 35a22 22 0 0 1 41-11 22 22 0 0 1 41 11c0 20-31 38-41 47Z" fill="#de4869" />
        <path d="M80 34q1-10 12-11" stroke="#ffa4b4" strokeWidth="5" strokeLinecap="round" />
      </g>
      <path d="M40 43v14m-7-7h14m129 5v18m-9-9h18m15-38v10m-5-5h10" stroke="#dd9154" strokeWidth="3" strokeLinecap="round" />
    </svg>
  </header>
}

function FavoriteShelf() {
  const { search } = useLocation()
  const [params, setParams] = useSearchParams()
  const term = params.get('search')?.slice(0, 255) || ''
  const page = Math.max(1, Math.min(2147483647, parseInt(params.get('page'), 10) || 1))
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const heading = useRef(null)
  const current = result?.search === search ? result : null
  const data = current?.data

  useEffect(() => {
    const controller = new AbortController()
    client.get('/auth/me/favorites/', {
      params: { page, search: term }, signal: controller.signal, inlineFeedback: true,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ search, data })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ search, error: true })
    })
    return () => controller.abort()
  }, [term, page, search, attempt])

  function navigate(query, number = 1, replace = false) {
    const next = new URLSearchParams()
    if (query) next.set('search', query)
    if (number > 1) next.set('page', number)
    setParams(next, { replace })
    if (number !== page) heading.current?.scrollIntoView?.({ block: 'start' })
  }

  function removed(id) {
    if (data.results.length === 1 && data.page > 1) {
      navigate(term, data.page - 1, true)
      return
    }
    setResult(previous => {
      if (!previous?.data || previous.search !== search) return previous
      const rows = previous.data.results.filter(book => book.id !== id)
      return { search, data: { ...previous.data, count: previous.data.count - 1, results: rows } }
    })
    setAttempt(n => n + 1)
  }

  return <section ref={heading} className="scroll-mt-28">
    <FavoriteHeader count={data?.count} filtered={Boolean(term)} />
    {(term || data?.count > 0) && <div className="my-5 flex flex-wrap items-center justify-between gap-3">
      <ShelfSearch label="جست‌وجو در علاقه‌مندی‌ها" key={term} term={term} onSearch={navigate} />
      <Link to="/resources" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-bold text-indigo-700 dark:text-cyan-200">
        <Library size={18} aria-hidden="true" />کاتالوگ کتاب‌ها<ArrowLeft size={16} aria-hidden="true" />
      </Link>
    </div>}
    {!current ? <LoadingDots label="در حال دریافت علاقه‌مندی‌ها…" /> : current.error ?
      <div className="mt-5"><FeedbackPanel kind="error" message="دریافت علاقه‌مندی‌ها ممکن نشد."
        onRetry={() => { setResult(null); setAttempt(n => n + 1) }} /></div> :
      data.results.length ? <>
        <ResourceGrid sidebar resources={data.results} favoritesQuery={search} onRemove={removed} />
        {data.pages > 1 && <nav aria-label="صفحه‌بندی علاقه‌مندی‌ها" className="mt-7 flex items-center justify-center gap-5">
          <button type="button" className="glass-btn-secondary" disabled={data.page <= 1} onClick={() => navigate(term, data.page - 1)} aria-label="صفحه قبلی"><ChevronRight size={18} /></button>
          <span className="text-sm font-bold" aria-live="polite">{fa(data.page)} از {fa(data.pages)}</span>
          <button type="button" className="glass-btn-secondary" disabled={data.page >= data.pages} onClick={() => navigate(term, data.page + 1)} aria-label="صفحه بعدی"><ChevronLeft size={18} /></button>
        </nav>}
      </> : term ? <FeedbackPanel message="کتابی با این جست‌وجو پیدا نشد.">
        <button type="button" className="glass-btn-secondary" onClick={() => navigate('')}>نمایش همه علاقه‌مندی‌ها</button>
      </FeedbackPanel> :
        <div className="mt-6 flex flex-col items-center gap-4 rounded-3xl border border-stone-200 bg-white px-5 py-12 text-center dark:border-white/10 dark:bg-slate-900">
          <Heart aria-hidden="true" className="size-10 text-rose-500" strokeWidth={1.6} />
          <h2 className="text-lg font-extrabold">هنوز کتابی ذخیره نکرده‌ای</h2>
          <p className="max-w-sm text-sm leading-7 text-slate-600 dark:text-slate-300">روی قلب کنار کتاب دلخواهت در کاتالوگ بزن تا اینجا پیدایش کنی.</p>
          <Link className="glass-btn-primary" to="/resources">رفتن به کاتالوگ<ArrowLeft size={17} aria-hidden="true" /></Link>
        </div>}
  </section>
}

export default function Favorites() {
  const { user } = useAuth()
  return <FavoriteShelf key={user.id} />
}
