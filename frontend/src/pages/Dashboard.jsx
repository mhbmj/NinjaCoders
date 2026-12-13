import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, Library, Plus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import axiosClient from '../api/axiosClient'
import { toPersianDigits } from '../utils/digits'

const labels = { draft: 'پیش‌نویس', published: 'منتشرشده', archived: 'بایگانی‌شده' }

export default function Dashboard() {
  const { isAdmin } = useAuth()
  const [summary, setSummary] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get('/resources/', { params: { page: 1, page_size: 5 }, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return
        const rows = Array.isArray(data) ? data : data.results
        if (!Array.isArray(rows)) throw new Error('Invalid resource list')
        setSummary({ rows: rows.slice(0, 5), count: data.count ?? (data.next ? null : rows.length) })
      })
      .catch(() => {
        if (!controller.signal.aborted) setSummary({ error: true })
      })
    return () => controller.abort()
  }, [attempt])

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black sm:text-3xl">{isAdmin ? 'پنل مدیر' : 'پنل کتابدار'}</h1>
        <Link to="/create-resource" className="glass-btn-primary inline-flex min-h-11 items-center gap-2 px-4 py-2 text-sm">
          <Plus size={18} />افزودن منبع
        </Link>
      </div>
      <div className="relative isolate flex items-center justify-between overflow-hidden rounded-3xl bg-gradient-to-l from-indigo-950 via-indigo-800 to-blue-600 p-6 text-white shadow-lg sm:p-8">
        <div>
          <p className="font-medium text-indigo-100">مجموع منابع کتابخانه</p>
          <p className="mt-3 text-4xl font-black" aria-live="polite">
            {summary?.count != null ? toPersianDigits(summary.count) : '—'}
          </p>
        </div>
        <Library size={108} strokeWidth={1.3} className="absolute -bottom-3 left-6 -z-10 -rotate-12 text-white/30 sm:left-12 sm:size-36" aria-hidden="true" />
      </div>
      <section className="glass-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">مرور منابع</h2>
          <Link to="/dashboard/resources" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-indigo-700 dark:text-cyan-300">
            مشاهدهٔ همه <ArrowLeft size={17} />
          </Link>
        </div>
        {!summary ? <p role="status" className="py-6">در حال دریافت منابع…</p> : summary.error ? (
          <div role="alert" className="py-4">
            دریافت منابع ممکن نشد.
            <button type="button" className="min-h-11 px-3 font-semibold text-indigo-700 dark:text-cyan-300"
              onClick={() => { setSummary(null); setAttempt(value => value + 1) }}>تلاش دوباره</button>
          </div>
        ) : !summary.rows.length ? <p className="py-6">هنوز منبعی ثبت نشده است.</p> : (
          <ul className="mt-2 divide-y divide-slate-200 dark:divide-white/10">
            {summary.rows.map(row => (
              <li key={row.id}>
                <Link to={'/resources/' + row.id} state={{ managementQuery: '' }}
                  className="flex items-center gap-3 rounded-xl px-1 py-3 hover:bg-indigo-50 dark:hover:bg-white/5 sm:px-3">
                  <span className="grid h-14 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 dark:bg-slate-800">
                    {row.cover_image ? <img src={row.cover_image} alt="" className="h-14 w-11 object-contain p-1" /> : <BookOpen size={20} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">{toPersianDigits(row.title || 'بدون عنوان')}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800">{labels[row.status] || 'نامشخص'}</span>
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
