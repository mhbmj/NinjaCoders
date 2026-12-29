import ResourceListFeedback from '../components/ResourceListFeedback'
import LoadingDots from '../components/LoadingDots'
import { toPersianDigits } from '../utils/digits'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { BookOpen, PlusCircle, SlidersHorizontal, ChevronDown } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { fetchCatalog, readFilters } from '../api/catalog'
import CatalogFilters from '../components/CatalogFilters'
import CatalogSearch from '../components/CatalogSearch'
import ResourceGrid from '../components/ResourceGrid'

// Keep positions by history entry so a fresh catalog visit starts at the top.
const positions = new Map()

export default function Catalog() {
  const { isLibrarian } = useAuth()
  const [response, setResponse] = useState(null)
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const search = params.get('search') || ''
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  const searchInput = useRef(null)
  const searchTimer = useRef(null)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)
  const [sidebar, setSidebar] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)')
    const resize = () => {
      setSidebar(media.matches)
      setOpen(false)
    }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const isLoading = response?.params !== params || response?.attempt !== attempt
  const { results: resources = [], count: total = resources.length, next: hasNext, error, unavailable, suggestions, correction } =
    isLoading ? {} : response.data
  const alternatives = [...new Set([correction, ...(Array.isArray(suggestions) ? suggestions : [])]
    .filter(term => typeof term === 'string' && term.trim() && term !== search))].slice(0, 5)
  const trigger = useRef(null)
  const results = useRef(null)
  const filters = readFilters(params)
  const filterCount = Object.entries(filters).reduce((count, [key, value]) =>
    key === 'calendar_type' ? count : count + (Array.isArray(value) ? value.length : 1), 0)
  const hasFilters = filterCount > 0

  function rememberPosition() {
    positions.set(location.key, window.scrollY)
    if (positions.size > 40) positions.delete(positions.keys().next().value)
  }

  useLayoutEffect(() => {
    if (isLoading) return
    const saved = positions.get(location.key) ?? positions.get(location.state?.catalogKey)
    if (saved != null) window.scrollTo(0, saved)
  }, [isLoading, location.key, location.state])

  const missingPage = page > 1 && !isLoading && !unavailable && !error && !resources.length
  function firstPage() {
    const next = new URLSearchParams(params)
    next.delete('page')
    setParams(next, { replace: true })
  }

  function closePanel() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  function liveSearch(term) {
    clearTimeout(searchTimer.current)
    if (term === search) return
    searchTimer.current = setTimeout(() => {
      setParams(term ? { search: term, ...filters } : filters, { replace: true })
    }, 200)
  }

  useEffect(() => {
    const input = searchInput.current
    if (input.value.trim() !== search) input.value = search
    return () => clearTimeout(searchTimer.current)
  }, [params, search])

  function applyFilters(selected) {
    clearTimeout(searchTimer.current)
    const term = searchInput.current.value.trim()
    setParams(term ? { search: term, ...selected } : selected)
  }

  function submitSearch() {
    applyFilters(filters)
    requestAnimationFrame(() => results.current?.focus())
  }

  useEffect(() => {
    const controller = new AbortController()
    fetchCatalog(params, controller.signal).then(data => {
      if (!controller.signal.aborted) setResponse({ params, attempt, data })
    }).catch(cause => {
      if (controller.signal.aborted) return
      const data = cause?.response?.data?.code === 'filter_unavailable'
        ? { unavailable: true }
        : { error: cause?.response?.status || true }
      setResponse({ params, attempt, data })
    })
    return () => controller.abort()
  }, [params, attempt])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-950 dark:text-white sm:text-3xl">کاتالوگ منابع</h1>
        {isLibrarian && (
          <Link
            to="/create-resource"
            className="glass-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm"
          >
            <PlusCircle className="w-4 h-4" />
            <span>ثبت کتاب جدید</span>
          </Link>
        )}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2 sm:gap-3">
        <CatalogSearch search={search} inputRef={searchInput} onLiveSearch={liveSearch} onSearch={submitSearch} />
        {!sidebar && <button type="button" ref={trigger} aria-expanded={open}
          aria-controls={open ? 'catalog-filters' : undefined}
          onClick={() => setOpen(current => !current)}
          className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-3 text-sm font-bold text-blue-700 hover:bg-blue-100 dark:border-cyan-800 dark:bg-cyan-950 dark:text-cyan-200 md:px-5">
          <SlidersHorizontal size={19} aria-hidden="true" />
          <span>فیلترها</span>
          {filterCount > 0 && <span className="rounded-full bg-blue-700 px-2 text-white dark:bg-cyan-200 dark:text-slate-950">{toPersianDigits(filterCount)}</span>}
          <ChevronDown size={16} aria-hidden="true" className={open ? 'hidden rotate-180 md:block' : 'hidden md:block'} />
        </button>}
      </div>

      <CatalogFilters params={params} sidebar={sidebar} open={open} close={closePanel} apply={applyFilters}>
        <h2 ref={results} tabIndex={-1} className="mb-5 flex scroll-mt-28 items-center gap-2.5 text-lg font-bold text-slate-900 outline-none dark:text-white">
          <span>{search || hasFilters ? 'نتایج جست‌وجو' : 'همهٔ منابع'}</span>
          {!unavailable && !isLoading && !error && !missingPage && <span aria-live="polite" className="text-xs px-2.5 py-1 rounded-full bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 font-medium">
            {`${toPersianDigits(total)} عنوان`}
          </span>}
        </h2>

        {search && alternatives.length > 0 && <div className="mb-5 flex flex-wrap items-center gap-2 text-sm" aria-label="پیشنهادهای جست‌وجو">
          <span>منظورتان این بود؟</span>
          {alternatives.map(term => <button key={term} type="button" className="glass-btn-secondary break-all"
            onClick={() => { clearTimeout(searchTimer.current); setParams({ ...filters, search: term }) }}>{term}</button>)}
        </div>}
        {/* Resource Grid / Loading / Empty State */}
        {isLoading ? (
          <LoadingDots label="در حال دریافت منابع…" className="min-h-72" />
        ) : error || missingPage ? (
          <ResourceListFeedback status={error || 404} onFirstPage={page > 1 ? firstPage : undefined}
            onRetry={() => setAttempt(value => value + 1)} />
        ) : unavailable ? (
          <p role="status">سرور هنوز از این ترکیب فیلترها پشتیبانی نمی‌کند. برای دیدن نتایج، فیلترها را تغییر دهید.</p>
        ) : resources.length > 0 ? (
          <ResourceGrid sidebar={sidebar} resources={resources} catalogQuery={params.toString()}
            catalogKey={location.key} onOpen={rememberPosition} />
        ) : search || hasFilters ? (
          <ResourceListFeedback onClear={() => setParams({})} />
        ) : (
          /* Empty state */
          <div className="glass-card p-12 text-center max-w-lg mx-auto my-12">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-200/80 dark:bg-cyan-500/10 dark:border-cyan-400/30 flex items-center justify-center text-blue-600 dark:text-cyan-300 mx-auto mb-4 shadow-sm backdrop-blur-xl">
              <BookOpen className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{isLibrarian ? 'هنوز منبعی ثبت نشده است' : 'فهرست منابع خالی است'}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
              {isLibrarian ? 'اولین کتاب یا سند دیجیتال را بارگذاری کنید.' : 'در حال حاضر منبعی برای نمایش وجود ندارد.'}
            </p>
            {isLibrarian && (
              <Link
                to="/create-resource"
                className="glass-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
              >
                <PlusCircle className="w-4 h-4" />
                <span>بارگذاری اولین کتاب</span>
              </Link>
            )}
          </div>
        )}
        {!isLoading && !error && !unavailable && !missingPage && (page > 1 || hasNext) && (
          <nav aria-label="صفحه‌بندی کاتالوگ" className="flex justify-center gap-6 my-6">
            <button disabled={page === 1} onClick={() => setParams({ ...filters, page: String(page - 1), search })}>قبلی</button>
            <span>صفحه {page.toLocaleString('fa-IR')}</span>
            <button disabled={!hasNext} onClick={() => setParams({ ...filters, page: String(page + 1), search })}>بعدی</button>
          </nav>
        )}
      </CatalogFilters>
    </div>
  )
}
