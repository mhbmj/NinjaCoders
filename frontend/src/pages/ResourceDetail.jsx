import LoadingDots from '../components/LoadingDots'
import { toPersianDigits } from '../utils/digits'
import React, { useState, useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'
import ArchiveResourceButton from '../components/ArchiveResourceButton'
import { LANGUAGE_OPTIONS } from '../utils/resourceValidation'

const languageName = code => LANGUAGE_OPTIONS.find(item => item.value === code)?.label || code

export default function ResourceDetail() {
  const { state } = useLocation()
  const { catalogQuery, managementQuery } = state ?? {}
  const { isAuthenticated, isLibrarian, loading } = useAuth()
  const fromManagement = typeof managementQuery === 'string'
  const { id } = useParams()
  const [resource, setResource] = useState(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setResource(null)
    setMessage('')
    axiosClient.get(`/resources/${id}/`, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResource(data)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setMessage(error.response?.status === 404 ? 'منبع پیدا نشد.' : 'دریافت مشخصات منبع ممکن نشد.')
        }
      })
    return () => controller.abort()
  }, [id])

  const translators = resource?.translators?.map(person => person?.name).filter(Boolean).join('، ')
  const details = resource ? [
    ['نویسندگان', resource.authors?.map(author => author?.name).filter(Boolean).join('، ')],
    ['سال انتشار', resource.publication_year],
    ['زبان', languageName(resource.language)],
    ...(resource.original_language ? [['زبان اصلی اثر', languageName(resource.original_language)]] : []),
    ...(translators ? [['مترجمان', translators]] : []),
    ...(resource.page_count ? [['تعداد صفحات', resource.page_count]] : []),
    ['قالب فایل', resource.file_type?.toUpperCase()],
    ...(resource.isbn ? [['شابک', resource.isbn]] : []),
  ] : []

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      <Link
        to={fromManagement
          ? { pathname: '/dashboard/resources', search: managementQuery }
          : { pathname: '/resources', search: catalogQuery || '' }}
        className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-blue-700 hover:bg-blue-500/10 dark:text-cyan-300"
      >
        <ArrowRight size={18} aria-hidden="true" />
        {fromManagement ? 'بازگشت به مدیریت منابع' : 'بازگشت به کاتالوگ'}
      </Link>
      <article className="glass-card p-5 sm:p-8 lg:p-10">
        {message ? <p role="alert">{message}</p> : resource ? (
          <div className="grid items-start gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:gap-10">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 md:col-start-1 md:row-start-1">
              <h1 className="min-w-0 break-words text-2xl font-black leading-snug text-slate-950 dark:text-white sm:text-3xl">
                {toPersianDigits(resource.title || 'بدون عنوان')}
              </h1>
              {!loading && isAuthenticated && isLibrarian && (
                <Link
                  to={`/dashboard/resources/${id}/edit`}
                  state={state}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-slate-300 px-3 text-sm font-bold text-blue-700 hover:bg-blue-500/10 focus-visible:outline-blue-600 dark:border-slate-600 dark:text-cyan-300"
                >
                  ویرایش منبع
                </Link>
              )}
              {!loading && isAuthenticated && isLibrarian && (
                resource.status === 'archived' ? (
                  <span role="status" className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium dark:bg-slate-700">بایگانی‌شده</span>
                ) : (
                  <ArchiveResourceButton key={resource.id} resource={resource} onArchived={archivedId => {
                    setResource(current => current?.id === archivedId ? { ...current, status: 'archived' } : current)
                  }} />
                )
              )}
            </div>

            <div className="grid min-h-56 place-items-center rounded-2xl bg-white p-4 md:col-start-2 md:row-span-2 md:row-start-1">
              {resource.cover_image ? (
                <img
                  src={resource.cover_image}
                  alt={'جلد ' + resource.title}
                  className="max-h-72 w-full object-contain md:max-h-96"
                />
              ) : (
                <BookOpen size={52} aria-hidden="true" className="text-slate-400" />
              )}
            </div>

            <dl className="grid min-w-0 grid-cols-2 gap-3 md:col-start-1 md:row-start-2">
              {details.map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-200/80 bg-white/70 p-3 dark:border-white/10 dark:bg-slate-900/60 sm:p-4">
                  <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-bold text-slate-900 dark:text-slate-100">{toPersianDigits(value || 'نامشخص')}</dd>
                </div>
              ))}
            </dl>
            {resource.description && (
              <section className="min-w-0 border-t border-slate-200 pt-5 dark:border-white/10 md:col-span-2 md:row-start-3">
                <h2 className="mb-2 font-bold">توضیحات</h2>
                <p className="whitespace-pre-line break-words text-justify text-sm leading-7 text-slate-700 dark:text-slate-300">{toPersianDigits(resource.description)}</p>
              </section>
            )}
          </div>
        ) : <LoadingDots label="در حال دریافت مشخصات…" />}
      </article>
    </div>
  )
}
