import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import axiosClient from '../api/axiosClient'
import ArchiveResourceButton from '../components/ArchiveResourceButton'
import { toPersianDigits } from '../utils/digits'

const statuses = {
  draft: ['پیش‌نویس', 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'],
  published: ['منتشرشده', 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'],
  archived: ['بایگانی‌شده', 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'],
}
const secondary = 'inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-blue-600 disabled:opacity-50 dark:text-cyan-300 dark:hover:bg-slate-800'

export default function ManageResources() {
  const [params, setParams] = useSearchParams()
  const { search } = useLocation()
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState(null)
  const [categories, setCategories] = useState(new Map())
  const result = response?.page === page ? response : { state: 'loading' }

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
    axiosClient.get('/resources/', { params: { page }, signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return
      setResponse({
        page,
        state: 'ready',
        rows: Array.isArray(data) ? data : data.results,
        hasNext: Boolean(data.next),
        hasPrevious: Boolean(data.previous),
      })
    }).catch(() => {
      if (!controller.signal.aborted) setResponse({ page, state: 'error' })
    })
    return () => controller.abort()
  }, [page, attempt])

  const changePage = nextPage => {
    setResponse(null)
    setParams(nextPage === 1 ? {} : { page: String(nextPage) })
  }

  const markArchived = id => {
    setResponse(current => current?.state === 'ready' ? {
      ...current,
      rows: current.rows.map(row => row.id === id ? { ...row, status: 'archived' } : row),
    } : current)
  }

  return (
    <div dir="rtl">
      <section className="glass-card p-4 text-slate-900 dark:text-slate-100 sm:p-8" aria-labelledby="manage-resources-title">
        <h1 id="manage-resources-title" className="mb-6 mt-2 text-xl font-bold sm:text-2xl">مدیریت منابع</h1>

        {result.state === 'loading' && <LoadingDots label="در حال دریافت منابع…" />}
        {result.state === 'error' && (
          <div className="rounded-xl border border-rose-200 p-4 dark:border-rose-900">
            <p role="alert" className="text-rose-800 dark:text-rose-200">دریافت منابع ناموفق بود. دوباره تلاش کنید.</p>
            <button type="button" className={secondary} onClick={() => {
              setResponse(null)
              setAttempt(value => value + 1)
            }}>تلاش دوباره</button>
          </div>
        )}
        {result.state === 'ready' && (
          <>
            {result.rows.length === 0 ? (
              <p className="rounded-xl border border-slate-200 p-5 dark:border-slate-700">هنوز منبعی ثبت نشده است.</p>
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
                        <tr key={resource.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center p-2 sm:table-row sm:p-0">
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
                          <td className="px-2 py-3 sm:px-4">
                            <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${color}`}>{label}</span>
                          </td>
                          <td className="break-words px-2 py-3 sm:px-4">
                            {resource.status !== 'archived' && <ArchiveResourceButton resource={resource} onArchived={markArchived} />}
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
