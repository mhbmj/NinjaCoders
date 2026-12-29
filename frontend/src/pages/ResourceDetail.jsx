import FeedbackPanel from '../components/FeedbackPanel'
import ResourceAccess from '../components/ResourceAccess'
import ResourceCover from '../components/ResourceCover'
import useLookupOptions from '../hooks/useLookupOptions'
import LoadingDots from '../components/LoadingDots'
import { toPersianDigits } from '../utils/digits'
import React, { useState, useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen } from 'lucide-react'
import ActionIcon from '../components/ActionIcon'
import axiosClient from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'
import ArchiveResourceButton from '../components/ArchiveResourceButton'
import { LANGUAGE_OPTIONS } from '../utils/resourceValidation'

const languageName = code => LANGUAGE_OPTIONS.find(item => item.value === code)?.label || code

function LookupName({ path, id }) {
  const [options, status] = useLookupOptions(path, id)
  if (status === 'loading') return <LoadingDots inline />
  if (status === 'error') return 'در دسترس نیست'
  const item = options.find(option => String(option.id) === String(id))
  return item?.name || item?.title || 'نامشخص'
}

function relatedName(value, path) {
  if (value?.name || value?.title) return value.name || value.title
  const id = typeof value === 'object' ? value?.id : value
  if (!id) return 'نامشخص'
  if (!/^\d+$/.test(id)) return String(id)
  return <LookupName path={path} id={id} />
}

export default function ResourceDetail() {
  const { id } = useParams()
  React.useLayoutEffect(() => { if (window.scrollY) window.scrollTo(0, 0) }, [id])
  const { isAuthenticated, isLibrarian, loading, user } = useAuth()
  if (loading) return <LoadingDots label="در حال دریافت مشخصات…" />
  return <ResourceView key={`${id}:${isAuthenticated}:${user?.id}`} id={id}
    isAuthenticated={isAuthenticated} isLibrarian={isLibrarian} />
}

function ResourceView({ id, isAuthenticated, isLibrarian }) {
  const { state } = useLocation()
  const { catalogQuery, managementQuery } = state ?? {}
  const fromManagement = typeof managementQuery === 'string'
  const [resource, setResource] = useState(null)
  const [failure, setFailure] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [viewKey] = useState(() => globalThis.crypto?.randomUUID?.())

  useEffect(() => {
    if (!viewKey || resource?.status !== 'published' || String(resource.id) !== id) return
    // Recording a view must not block reading the detail page.
    axiosClient.post(`/resources/${id}/views/`, {}, {
      headers: { 'Idempotency-Key': viewKey }, inlineError: true,
    })?.catch(() => {})
  }, [resource, id, viewKey])

  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get(`/resources/${id}/`, { signal: controller.signal, inlineFeedback: true })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResource(data)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setFailure(error.response?.status || true)
        }
      })
    return () => controller.abort()
  }, [id, attempt])

  const authors = resource?.authors?.map(person => person?.name).filter(Boolean).join('، ')
  const translators = resource?.translators?.map(person => person?.name).filter(Boolean).join('، ')
  const details = resource ? [
    ['ناشر', resource.publisher_name || relatedName(resource.publisher, '/publishers/')],
    ['دسته‌بندی', resource.category_name || relatedName(resource.category, '/categories/')],
    ['سال انتشار', resource.publication_year],
    ['زبان', languageName(resource.language)],
    ...(resource.original_language ? [['زبان اصلی اثر', languageName(resource.original_language)]] : []),
    ...(resource.page_count ? [['تعداد صفحات', resource.page_count]] : []),
    ['قالب فایل', resource.file_type?.toUpperCase()],
    ...(resource.isbn ? [['شابک', resource.isbn]] : []),
  ] : []

  return (
    <div className="mx-auto max-w-5xl px-4 py-4 text-slate-900 dark:text-slate-100 sm:px-6 sm:py-6">
      <Link
        state={state?.catalogKey ? { catalogKey: state.catalogKey } : undefined}
        to={fromManagement
          ? { pathname: '/dashboard/resources', search: managementQuery }
          : { pathname: '/resources', search: catalogQuery || '' }}
        className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-indigo-700 hover:bg-indigo-500/10 dark:text-cyan-300"
      >
        <ArrowRight size={18} aria-hidden="true" />
        {fromManagement ? 'بازگشت به مدیریت منابع' : 'بازگشت به کاتالوگ'}
      </Link>
      <article className="glass-card p-3 sm:p-8 lg:p-10">
        {failure ? <FeedbackPanel kind={failure === 403 ? 'forbidden' : 'error'}
          message={failure === 403 ? 'اجازه مشاهده این منبع را ندارید.' : failure === 404 ? 'منبع پیدا نشد.' : 'دریافت مشخصات منبع ممکن نشد.'}
          onRetry={failure === 404 ? undefined : () => { setFailure(null); setAttempt(n => n + 1) }} /> : resource ? (
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3 sm:gap-6 md:grid-cols-[minmax(0,1fr)_34%] md:gap-x-10">
            <div className="col-start-2 row-start-1 grid aspect-[3/4] w-full place-items-center self-start rounded-xl border border-stone-100 bg-white p-1 md:row-span-3 md:aspect-square md:self-center md:p-3">
              <ResourceCover
                src={resource.cover_image}
                alt={'جلد ' + (resource.title || 'بدون عنوان')}
                className="h-full min-h-0 w-full object-contain"
                fallback={
                  <div className="flex flex-col items-center gap-1 text-center text-xs text-slate-500">
                    <BookOpen className="size-7 md:size-12" aria-hidden="true" />
                    بدون تصویر جلد
                  </div>
                }
              />
            </div>
            <div className="contents">
              <header className="col-start-1 row-start-1 flex min-w-0 flex-wrap content-center items-center gap-2">
                <h1 className="min-w-0 flex-auto break-words text-lg font-black leading-relaxed text-slate-950 dark:text-white sm:text-3xl sm:leading-relaxed">
                  {toPersianDigits(resource.title || 'بدون عنوان')}
                </h1>
                {isAuthenticated && isLibrarian && resource.status !== 'archived' && (
                  <ActionIcon action="edit" label="ویرایش منبع" to={`/dashboard/resources/${id}/edit`} state={state} />
                )}
                {isAuthenticated && isLibrarian && (
                  resource.status === 'archived' ? (
                    <span role="status" className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium dark:bg-slate-700">بایگانی‌شده</span>
                  ) : (
                    <ArchiveResourceButton key={resource.id} resource={resource} onArchived={archivedId => {
                      setResource(current => current?.id === archivedId ? { ...current, status: 'archived' } : current)
                    }} />
                  )
                )}
              </header>

              <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-1">
                <ResourceAccess resource={resource} signedIn={isAuthenticated} />
              </div>
              <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-1">
              <dl className="space-y-2 break-words text-sm leading-7 sm:text-base">
                <div className="flex gap-3">
                  <dt className="shrink-0 text-slate-600 dark:text-slate-400">نویسندگان</dt>
                  <dd className="min-w-0 font-bold">{authors || 'نامشخص'}</dd>
                </div>
                {translators && <div className="flex gap-3">
                  <dt className="shrink-0 text-slate-600 dark:text-slate-400">مترجمان</dt>
                  <dd className="min-w-0 font-bold">{translators}</dd>
                </div>}
              </dl>
              <dl className="mt-5 grid grid-cols-2 gap-x-5 border-t border-stone-200 dark:border-white/10">
                {details.map(([label, value]) => (
                  <div key={label} className="min-w-0 border-b border-stone-200 py-3 dark:border-white/10">
                    <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">{label}</dt>
                    <dd className="mt-1 break-words text-sm font-bold"><bdi>{React.isValidElement(value) ? value : toPersianDigits(value || 'نامشخص')}</bdi></dd>
                  </div>
                ))}
              </dl>
              </div>
            </div>
            {resource.description && (
              <section className="col-span-2 min-w-0 border-t border-stone-200 pt-6 dark:border-white/10 md:col-span-2">
                <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
                  <BookOpen size={20} aria-hidden="true" className="text-indigo-700 dark:text-cyan-300" />توضیحات
                </h2>
                <p className="whitespace-pre-line break-words text-justify text-sm leading-8 text-slate-700 dark:text-slate-300 sm:text-base sm:leading-9">{toPersianDigits(resource.description)}</p>
              </section>
            )}
          </div>
        ) : <LoadingDots label="در حال دریافت مشخصات…" />}
      </article>
    </div>
  )
}
