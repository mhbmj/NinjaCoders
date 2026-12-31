import FeedbackPanel from '../components/FeedbackPanel'
import ResourceAccess from '../components/ResourceAccess'
import ResourceCover from '../components/ResourceCover'
import FavoriteButton from '../components/FavoriteButton'
import useLookupOptions from '../hooks/useLookupOptions'
import LoadingDots from '../components/LoadingDots'
import { toPersianDigits } from '../utils/digits'
import React, { useState, useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, NotebookText, AlignRight } from 'lucide-react'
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
  const { catalogQuery, managementQuery, libraryQuery, favoritesQuery } = state ?? {}
  const fromFavorites = typeof favoritesQuery === 'string'
  const fromLibrary = typeof libraryQuery === 'string'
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
    <div className="mx-auto max-w-7xl px-3 pt-1 text-slate-900 dark:text-slate-100 sm:px-6 sm:pt-3 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1 sm:mb-6">
        <Link
          state={state?.catalogKey ? { catalogKey: state.catalogKey } : undefined}
          to={fromFavorites ? { pathname: '/my-library/favorites', search: favoritesQuery }
            : fromLibrary ? { pathname: '/my-library', search: libraryQuery }
            : fromManagement ? { pathname: '/dashboard/resources', search: managementQuery }
              : { pathname: '/resources', search: catalogQuery || '' }}
          className="-mr-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-bold text-indigo-700 hover:bg-indigo-500/10 dark:text-cyan-300"
        >
          <ArrowRight size={18} aria-hidden="true" />
          {fromFavorites ? 'بازگشت به علاقه‌مندی‌ها' : fromLibrary ? 'بازگشت به کتابخانه من' : fromManagement ? 'بازگشت به مدیریت منابع' : 'بازگشت به کاتالوگ'}
        </Link>
        {resource && isAuthenticated && isLibrarian && (
          <div className="flex items-center gap-2">
            {resource.status === 'archived' ? (
              <span role="status" className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium dark:bg-slate-700">بایگانی‌شده</span>
            ) : (
              <>
                <ActionIcon action="edit" label="ویرایش منبع" to={`/dashboard/resources/${id}/edit`} state={state} />
                <ArchiveResourceButton key={resource.id} resource={resource} onRefresh={() => {
                  setResource(null)
                  setAttempt(n => n + 1)
                }} onArchived={archivedId => {
                  setResource(current => current?.id === archivedId ? { ...current, status: 'archived' } : current)
                }} />
              </>
            )}
          </div>
        )}
      </div>
      <article>
        {failure ? <FeedbackPanel kind={failure === 403 ? 'forbidden' : 'error'}
          message={failure === 403 ? 'اجازه مشاهده این منبع را ندارید.' : failure === 404 ? 'منبع پیدا نشد.' : 'دریافت مشخصات منبع ممکن نشد.'}
          onRetry={failure === 404 ? undefined : () => { setFailure(null); setAttempt(n => n + 1) }} /> : resource ? (
          <div className="grid items-start gap-y-6 rounded-3xl border border-stone-200/90 bg-white px-5 py-7 shadow-[0_8px_32px_-14px_rgba(47,39,28,0.15)] dark:border-white/10 dark:bg-[#232529] dark:shadow-none sm:gap-y-9 sm:p-8 md:grid-cols-[minmax(0,1fr)_36%] md:gap-x-8 lg:gap-x-12 lg:p-10 xl:gap-x-16 xl:p-12">
            <div className="flex items-center justify-center md:col-start-2 md:row-start-1 md:self-center">
              <ResourceCover
                src={resource.cover_image}
                alt={'جلد ' + (resource.title || 'بدون عنوان')}
                className="max-h-60 max-w-full rounded-lg object-contain sm:max-h-72 md:max-h-[clamp(22rem,36vw,30rem)]"
                fallback={
                  <div className="flex aspect-[2/3] w-32 flex-col items-center justify-center gap-4 rounded-lg border border-stone-200 bg-stone-50 text-sm font-medium text-stone-600 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-300 md:w-48">
                    <BookOpen className="size-12 text-stone-400 md:size-16" strokeWidth={1.4} aria-hidden="true" />
                    بدون تصویر جلد
                  </div>
                }
              />
            </div>

            <div className="min-w-0 md:col-start-1 md:row-start-1">
              <header>
                <div className="flex items-start justify-between gap-3">
                  <h1 className="min-w-0 break-words text-2xl font-black leading-relaxed text-slate-950 dark:text-white sm:text-3xl sm:leading-relaxed lg:text-4xl lg:leading-relaxed">
                    {toPersianDigits(resource.title || 'بدون عنوان')}
                  </h1>
                  <FavoriteButton book={resource} />
                </div>
                <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 break-words text-sm leading-7 sm:text-base sm:leading-8">
                  <div className="flex min-w-0 gap-2">
                    <dt className="shrink-0 text-slate-600 dark:text-slate-400">نویسندگان</dt>
                    <dd className="min-w-0 font-bold">{authors || 'نامشخص'}</dd>
                  </div>
                  {translators && <div className="flex min-w-0 gap-2">
                    <dt className="shrink-0 text-slate-600 dark:text-slate-400">مترجمان</dt>
                    <dd className="min-w-0 font-bold">{translators}</dd>
                  </div>}
                </dl>
              </header>

              <ResourceAccess resource={resource} signedIn={isAuthenticated} libraryQuery={libraryQuery} favoritesQuery={favoritesQuery} />

              <section className="mt-7 border-t border-stone-200 pt-7 dark:border-white/10 lg:mt-8 lg:pt-7">
                <h2 className="flex items-center gap-2.5 text-lg font-bold">
                  <NotebookText size={20} aria-hidden="true" className="text-indigo-700 dark:text-cyan-300" />
                  مشخصات کتاب
                </h2>
                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 lg:gap-y-8">
                  {details.map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-sm leading-6 text-slate-600 dark:text-slate-400">{label}</dt>
                      <dd className="mt-1.5 break-words text-base font-bold leading-7">
                        <bdi dir={label === 'شابک' ? 'ltr' : 'auto'}>{React.isValidElement(value) ? value : toPersianDigits(value || 'نامشخص')}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>

            {resource.description && (
              <section className="min-w-0 border-t border-stone-200 pt-7 dark:border-white/10 md:col-span-2 md:pt-9">
                <h2 className="mb-4 flex items-center gap-2.5 text-lg font-bold">
                  <AlignRight size={20} aria-hidden="true" className="text-indigo-700 dark:text-cyan-300" />توضیحات
                </h2>
                <p className="w-full whitespace-pre-line break-words text-base leading-9 sm:text-justify text-slate-700 dark:text-slate-300">{toPersianDigits(resource.description)}</p>
              </section>
            )}
          </div>
        ) : <LoadingDots label="در حال دریافت مشخصات…" />}
      </article>
    </div>
  )
}
