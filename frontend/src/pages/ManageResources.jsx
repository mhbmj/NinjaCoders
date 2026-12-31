import FeedbackPanel from '../components/FeedbackPanel'
import ResourceListFeedback from '../components/ResourceListFeedback'
import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useRef, useState } from 'react'
import GlassSelect from '../components/GlassSelect'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import ActionIcon from '../components/ActionIcon'
import axiosClient from '../api/axiosClient'
import ArchiveResourceButton from '../components/ArchiveResourceButton'
import { useAuth } from '../context/AuthContext'
import PermanentDeleteButton from '../components/PermanentDeleteButton'
import BatchDrafts from '../components/BatchDrafts'
import { RefreshCw, RotateCcw } from 'lucide-react'
import { toPersianDigits } from '../utils/digits'

const statuses = {
  draft: ['پیش‌نویس', 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'],
  published: ['منتشرشده', 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'],
  archived: ['بایگانی‌شده', 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'],
}
const secondary = 'glass-btn-secondary'
const stages = { pending: 'در صف', processing: 'در حال پردازش', ready: 'آماده', failed: 'ناموفق' }
const processingPollMs = 5000
const isExtracting = resource => ['pending', 'processing'].includes(resource.processing?.status)

function Processing({ resource, refresh }) {
  const [busy, setBusy] = useState(false)
  const state = resource.processing
  if (state === undefined) return null
  const failed = state?.status === 'failed'
  async function retry() {
    if (busy) return
    setBusy(true)
    try {
      await axiosClient.post(`/resources/${resource.id}/processing/retry/`, { attempt_id: state.attempt_id }, { inlineForbidden: true })
      refresh('درخواست پردازش مجدد ثبت شد.')
    } catch (error) {
      refresh(error.response?.status === 409 ? 'وضعیت فایل تغییر کرده است. فهرست به‌روز شد.'
        : error.response?.status === 403 ? 'اجازه پردازش مجدد این فایل را ندارید.'
          : 'پاسخ قطعی دریافت نشد. وضعیت تازه فایل را بررسی کنید.')
    } finally { setBusy(false) }
  }
  return <div className={`mt-2 text-xs leading-6 ${failed ? 'text-rose-800 dark:text-rose-300' : 'text-slate-600 dark:text-slate-300'}`}>
    <span className="inline-flex items-center gap-2" aria-live="polite">
      {isExtracting(resource) && <LoadingDots inline />}
      استخراج متن • {stages[state?.status] || 'بدون پردازش'}
    </span>
    {failed && <p>{state.error_message || 'متن فایل استخراج نشد.'}</p>}
    {failed && resource.status !== 'archived' && state.can_retry === true && state.attempt_id &&
      <button type="button" aria-label={busy ? 'در حال ارسال درخواست پردازش…' : 'تلاش مجدد برای ' + resource.title} aria-busy={busy} disabled={busy} onClick={retry}
        className="inline-flex min-h-11 items-center gap-1 font-bold text-indigo-800 dark:text-cyan-200">
        <RotateCcw size={14} />{busy ? 'در حال ارسال…' : 'تلاش مجدد'}
      </button>}
  </div>
}

export default function ManageResources() {
  const { isAdmin } = useAuth()
  const searchField = useRef(null)
  const [params, setParams] = useSearchParams()
  const { search } = useLocation()
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  const term = params.get('search') || ''
  const status = Object.hasOwn(statuses, params.get('status')) ? params.get('status') : ''
  const processing = Object.hasOwn(stages, params.get('processing_status')) ? params.get('processing_status') : ''
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState(null)
  const [categories, setCategories] = useState(new Map())
  const result = response?.search === search ? response : { state: 'loading' }

  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get('/categories/', { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return
      const items = Array.isArray(data) ? data : data.results
      setCategories(new Map(items.map(item => [item.id, item.name || item.title])))
    }).catch(() => {
      if (!controller.signal.aborted) setCategories(new Map())
    })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    const controller = new AbortController()
    const query = { page, search: term || undefined, status: status || undefined, include_processing: true, processing_status: processing || undefined }
    let timer

    function cancelPoll() {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', poll)
    }

    function poll() {
      if (document.hidden) return
      cancelPoll()
      loadPage(true)
    }

    // Wait for the current response before scheduling another list request.
    function schedulePoll() {
      document.addEventListener('visibilitychange', poll)
      if (!document.hidden) timer = setTimeout(poll, processingPollMs)
    }

    async function loadPage(background = false) {
      try {
        const { data } = await axiosClient.get('/resources/', { params: query, inlineFeedback: true, signal: controller.signal })
        if (controller.signal.aborted) return
        const rows = Array.isArray(data) ? data : data.results
        if (page > 1 && !rows.length) {
          setResponse({ search, state: 'error', status: 404 })
          return
        }
        setResponse({
          search,
          state: 'ready',
          rows,
          hasNext: Boolean(data.next),
          hasPrevious: Boolean(data.previous),
        })
        if (rows.some(isExtracting)) schedulePoll()
      } catch (error) {
        if (controller.signal.aborted) return
        const code = error.response?.status
        if (background && (!code || code >= 500)) {
          setResponse(current => current && { ...current, stale: true })
          schedulePoll()
          return
        }
        setResponse({ search, state: 'error', status: code })
      }
    }

    loadPage()
    return () => {
      cancelPoll()
      controller.abort()
    }
  }, [page, attempt, search, term, status, processing])

  function refresh(message = '') {
    setNotice(message)
    setResponse(null)
    setAttempt(value => value + 1)
  }

  const changePage = nextPage => {
    setResponse(null)
    const next = new URLSearchParams(params)
    if (nextPage === 1) next.delete('page')
    else next.set('page', nextPage)
    setParams(next)
  }

  const applyFilters = (changes = {}) => {
    const next = new URLSearchParams()
    const values = { search: searchField.current.value.trim(), status, processing_status: processing, ...changes }
    setNotice('')
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value)
    }
    setParams(next)
  }

  const markArchived = (id, version) => {
    if (status || result.rows?.some(isExtracting)) {
      setResponse(null)
      setAttempt(value => value + 1)
      return
    }
    setResponse(current => current?.state === 'ready' ? {
      ...current,
      rows: current.rows.map(row => row.id === id ? { ...row, status: 'archived', version } : row),
    } : current)
  }

  return (
    <div dir="rtl">
      <section className="glass-card p-4 text-slate-900 dark:text-slate-100 sm:p-8" aria-labelledby="manage-resources-title">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h1 id="manage-resources-title" className="text-xl font-bold sm:text-2xl">مدیریت منابع</h1>
          <button type="button" onClick={() => refresh()} disabled={result.state === 'loading'} className="glass-btn-secondary">
            <RefreshCw size={16}/>به‌روزرسانی
          </button>
        </div>
        <BatchDrafts refresh={refresh} />

        <form role="search" key={search} className="mb-5 flex flex-wrap gap-2"
          onSubmit={event => { event.preventDefault(); applyFilters() }}>
          <input ref={searchField} type="search" name="search" aria-label="جست‌وجوی منابع" placeholder="عنوان، نویسنده یا شابک"
            className="glass-field min-w-0 basis-full" maxLength={255} defaultValue={term} />
          <div className="grid min-w-0 basis-full gap-2 sm:grid-cols-2 xl:flex-1">
            <GlassSelect id="resource-status" aria-label="وضعیت انتشار" value={status} searchable={false}
              clearLabel="همهٔ وضعیت‌ها" options={Object.entries(statuses).map(([value, [label]]) => ({ value, label }))}
              onSelect={value => applyFilters({ status: value })} />
            <GlassSelect id="processing-status" aria-label="وضعیت پردازش" value={processing} searchable={false}
              clearLabel="همه مراحل پردازش" options={Object.entries(stages).map(([value, label]) => ({ value, label }))}
              onSelect={value => applyFilters({ processing_status: value })} />
          </div>
          <button type="submit" className="glass-btn-primary max-sm:flex-1">جست‌وجو</button>
          {(term || status || processing) && <button type="button" className={secondary} onClick={() => { setParams({}); setNotice('') }}>پاک کردن فیلترها</button>}
        </form>
        {notice && <p role="status" className="mb-4 text-sm">{notice}</p>}
        {result.stale && <p role="status" className="mb-4 text-sm">به‌روزرسانی وضعیت استخراج انجام نشد. دوباره تلاش می‌کنیم.</p>}

        {result.state === 'loading' && <LoadingDots label="در حال دریافت منابع…" />}
        {result.state === 'error' && (
          <ResourceListFeedback management status={result.status}
            onFirstPage={page > 1 ? () => changePage(1) : undefined}
            onRetry={() => {
              setResponse(null)
              setAttempt(value => value + 1)
            }} />
        )}
        {result.state === 'ready' && (
          <>
            {result.rows.length === 0 ? (
              <FeedbackPanel message={term || status || processing ? 'منبعی با این مشخصات پیدا نشد.' : 'هنوز منبعی ثبت نشده است.'} />
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="block w-full table-fixed text-start text-sm sm:table">
                  <thead className="sr-only bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:not-sr-only">
                    <tr>
                      <th scope="col" className="w-[32%] px-2 py-3 text-start sm:px-4">عنوان</th>
                      <th scope="col" className="w-[23%] px-2 py-3 text-start sm:px-4">دسته‌بندی</th>
                      <th scope="col" className="w-[23%] px-2 py-3 text-start sm:px-4">وضعیت</th>
                      <th scope="col" className="px-2 py-3 text-start sm:px-4">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="block divide-y divide-slate-200 dark:divide-slate-700 sm:table-row-group">
                    {result.rows.map(resource => {
                      const [label, color] = statuses[resource.status] || ['نامشخص', statuses.archived[1]]
                      const category = resource.category == null
                        ? 'بدون دسته‌بندی'
                        : categories.get(resource.category) || `دسته‌بندی ${toPersianDigits(resource.category)}`
                      return (
                        <tr key={resource.id} className="grid grid-cols-2 items-center p-2 sm:table-row sm:p-0">
                          <th scope="row" className="col-span-2 break-words px-2 py-3 text-start font-semibold sm:px-4">
                            <Link
                              to={`/resources/${resource.id}`}
                              state={{ managementQuery: search }}
                              className="rounded-sm text-blue-700 underline decoration-blue-400/60 underline-offset-4 focus-visible:outline-blue-600 dark:text-cyan-300"
                            >
                              {toPersianDigits(resource.title || 'بدون عنوان')}
                            </Link>
                          </th>
                          <td className="col-span-2 break-words px-2 pb-2 text-slate-600 dark:text-slate-300 sm:px-4 sm:py-3">{category}</td>
                          <td className="col-span-2 px-2 py-1 sm:py-3 sm:px-4">
                            <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${color}`}>{label}</span>
                            <Processing resource={resource} refresh={refresh} />
                          </td>
                          <td className="col-span-2 break-words px-2 py-3">
                            <div className="flex flex-wrap items-center gap-1">
                              {resource.status !== 'archived' && <>
                                <ActionIcon action="edit" to={`/dashboard/resources/${resource.id}/edit`} state={{ managementQuery: search }}
                                  label={'ویرایش ' + toPersianDigits(resource.title || 'بدون عنوان')} />
                                <ArchiveResourceButton resource={resource} onRefresh={refresh} onArchived={markArchived} />
                              </>}
                              {isAdmin && <PermanentDeleteButton resource={resource} refresh={refresh} />}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {(result.hasNext || result.hasPrevious) && (
              <nav aria-label="صفحه‌بندی منابع" className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <button type="button" className={secondary} disabled={!result.hasPrevious} onClick={() => changePage(page - 1)}>صفحهٔ قبل</button>
                <span className="text-sm">صفحهٔ {toPersianDigits(page)}</span>
                <button type="button" className={secondary} disabled={!result.hasNext} onClick={() => changePage(page + 1)}>صفحهٔ بعد</button>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  )
}
