import FeedbackPanel from '../components/FeedbackPanel'
import LibraryArtwork from '../components/LibraryArtwork'
import ResourceCover from '../components/ResourceCover'
import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { toPersianDigits } from '../utils/digits'

const labels = { draft: 'پیش‌نویس', published: 'منتشرشده', archived: 'بایگانی‌شده' }

const statusColors = {
  draft: 'bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200',
  published: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200',
  archived: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
}

export default function Dashboard() {
  const [summary, setSummary] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get('/resources/', { params: { page: 1, page_size: 5 }, inlineFeedback: true, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return
        const rows = Array.isArray(data) ? data : data.results
        if (!Array.isArray(rows)) throw new Error('Invalid resource list')
        setSummary({ rows: rows.slice(0, 5), count: data.count ?? (data.next ? null : rows.length) })
      })
      .catch(error => {
        if (!controller.signal.aborted) setSummary({ error: error.response?.status || true })
      })
    return () => controller.abort()
  }, [attempt])

  return (
    <section className="space-y-5">
      <div className="flex min-h-32 items-center justify-between gap-3 rounded-2xl bg-[#172a45] px-5 py-5 text-white sm:px-8 dark:border dark:border-white/10">
        <div>
          <p className="text-sm font-medium leading-6 text-slate-200 sm:text-base">مجموع منابع کتابخانه</p>
          <p className="mt-2 text-4xl font-black" aria-live="polite">
            {summary?.count != null ? toPersianDigits(summary.count) : '—'}
          </p>
        </div>
        <LibraryArtwork compact />
      </div>
      <section className="glass-card px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">مرور منابع</h2>
          <Link to="/dashboard/resources" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-indigo-700 dark:text-cyan-300">
            مشاهدهٔ همه <ArrowLeft size={17} />
          </Link>
        </div>
        {!summary ? <LoadingDots label="در حال دریافت منابع…" /> : summary.error ? (
          <FeedbackPanel kind={summary.error === 403 ? 'forbidden' : 'error'}
            message={summary.error === 403 ? 'اجازه مشاهده این فهرست را ندارید.' : 'دریافت منابع ممکن نشد.'}
            onRetry={() => { setSummary(null); setAttempt(value => value + 1) }} />
        ) : !summary.rows.length ? <FeedbackPanel message="هنوز منبعی ثبت نشده است." /> : (
          <ul className="mt-2 border-t border-stone-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10">
            {summary.rows.map(row => (
              <li key={row.id}>
                <Link to={'/resources/' + row.id} state={{ managementQuery: '' }}
                  className="flex items-center gap-3 rounded-xl px-1 py-3 hover:bg-indigo-50 dark:hover:bg-white/5 sm:px-3">
                  <span className="grid h-14 w-11 shrink-0 place-items-center rounded-lg border border-stone-100 bg-white text-slate-500">
                    <ResourceCover src={row.cover_image} className="h-14 w-11 object-contain p-1" fallback={<BookOpen size={20} />} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">{toPersianDigits(row.title || 'بدون عنوان')}</span>
                  {labels[row.status] && <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${statusColors[row.status]}`}>{labels[row.status]}</span>}
                  {row.file_type && <span className="hidden w-12 text-center text-xs text-slate-600 dark:text-slate-400 sm:block">{row.file_type.toUpperCase()}</span>}
                  <ArrowLeft size={16} className="hidden sm:block" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
