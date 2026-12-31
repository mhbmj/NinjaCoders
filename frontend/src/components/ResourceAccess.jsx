import React, { useRef, useState } from 'react'
import axiosClient from '../api/axiosClient'
import { BookOpen, Download, Globe2, LockKeyhole } from 'lucide-react'
import { Link } from 'react-router-dom'

const policies = { public: 'عمومی', members: 'ویژه اعضا', confidential: 'محرمانه' }
const actions = [
  { key: 'online_read', label: 'مطالعه آنلاین', Icon: BookOpen, url: 'online_read_url' },
  { key: 'download', label: 'دانلود', Icon: Download, url: 'download_link_url' },
]

function trustedLink(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const api = new URL(import.meta.env.VITE_API_URL || 'http://localhost:8000/api', window.location.origin)
    const link = new URL(value, api)
    if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return null
    return [api.origin, window.location.origin].includes(link.origin) ? link.href : null
  } catch {
    return null
  }
}

export function DownloadButton({ resource, primary, className, children }) {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function download() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const options = { inlineForbidden: true }
      const { data } = await axiosClient.post(`/resources/${resource.id}/download-link/`, {}, options)
      const token = new URL(data.download_url, window.location.origin).searchParams.get('token')
      if (!token) throw new Error('Missing download token')
      const file = await axiosClient.get('/files/download/', {
        ...options, params: { token }, responseType: 'blob',
      })
      const url = URL.createObjectURL(file.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `${resource.title || 'کتاب'}.${resource.file_type || 'bin'}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) {
      const status = reason.response?.status
      setError(status === 410 ? 'لینک منقضی یا منبع تغییر کرده است. دوباره دانلود کنید.'
        : status === 403 ? 'مجوز دانلود این منبع را ندارید.'
        : 'دریافت فایل ممکن نشد. دوباره تلاش کنید.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <>
    <button type="button" className={className || (primary ? 'glass-btn-primary' : 'glass-btn-secondary')} disabled={busy} onClick={download}>
      {busy ? 'در حال دریافت فایل…' : children}
    </button>
    {error && <p role="alert" className="col-span-2 text-rose-700 dark:text-rose-300">{error}</p>}
  </>
}

export default function ResourceAccess({ resource, signedIn, libraryQuery, favoritesQuery }) {
  const policy = resource.effective_access_policy || resource.access_policy
  if (resource.status === 'draft' || resource.status === 'archived') return null

  const PolicyIcon = policy === 'public' ? Globe2 : LockKeyhole
  const items = actions.map(action => {
    const decision = resource.access?.[action.key]
    const target = action.key === 'online_read'
      ? resource.online_read_url === `/api/resources/${resource.id}/read/` && `/resources/${resource.id}/read`
      : trustedLink(resource[action.url])
    const href = signedIn && decision?.allowed === true && target
    return { ...action, href, reason: decision?.allowed === false ? decision.reason : null }
  })
  const canRead = items.some(item => item.key === 'online_read' && item.href)
  const needsPlan = items.some(item => item.reason === 'subscription_required')
  const needsPermission = items.some(item => item.reason === 'permission_required')
  const unavailable = items.filter(item => !item.href && !['subscription_required', 'permission_required'].includes(item.reason))

  return (
    <section aria-label="دسترسی به منبع" className="mt-6 space-y-3 text-sm leading-7 text-slate-700 dark:text-slate-300 lg:mt-8">
      <div className="flex flex-col gap-3 lg:flex-row-reverse lg:items-center lg:justify-end lg:gap-6">
        <h2 className="flex shrink-0 items-center gap-2 font-medium">
          <PolicyIcon size={17} aria-hidden="true" />
          {policies[policy] || 'دسترسی به منبع'}
        </h2>
        <div className="grid w-full max-w-md grid-cols-2 gap-2 sm:gap-3 [&>*:not(p)]:min-h-12 [&>*:not(p)]:px-1">
          {items.map(({ key, href, Icon, label }) => {
            const content = <><Icon size={17} aria-hidden="true" />{label}</>
            if (href && key === 'download') return <DownloadButton key={key} resource={resource} primary={!canRead}>{content}</DownloadButton>
            return href
              ? <Link key={key} to={href} state={{ title: resource.title, libraryQuery, favoritesQuery }} className="glass-btn-primary">{content}</Link>
              : <button key={key} type="button" disabled className="glass-btn-secondary border-stone-200 bg-stone-50 text-stone-500 disabled:opacity-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">{content}</button>
          })}
        </div>
      </div>
      {!signedIn ? (
        <p>برای بررسی دسترسی به مطالعه و دانلود، <Link className="font-bold underline" to="/login" state={{ from: '/resources/' + resource.id }}>وارد حساب شوید</Link>.</p>
      ) : (
        <>
          {needsPlan && <p>برای {items.filter(i => i.reason === 'subscription_required').map(i => i.label).join(' و ')} به اشتراک پوشش‌دهنده یا مجوز اختصاصی نیاز دارید.</p>}
          {needsPermission && <p>برای {items.filter(i => i.reason === 'permission_required').map(i => i.label).join(' و ')} مجوز اختصاصی لازم است.</p>}
          {unavailable.length > 0 && <p>{unavailable.map(i => i.label).join(' و ')} در حال حاضر در دسترس نیست.</p>}
          {!resource.access && policy === 'confidential' && <p>مطالعه و دانلود هر کدام مجوز اختصاصی می‌خواهند.</p>}
          {!resource.access && policy === 'members' && <p>دسترسی با اشتراک پوشش‌دهنده یا مجوز اختصاصی امکان‌پذیر است.</p>}
          {(needsPlan || (!resource.access && policy === 'members')) && <Link className="font-bold underline" to="/subscriptions">مشاهده طرح‌های اشتراک</Link>}
        </>
      )}
    </section>
  )
}
