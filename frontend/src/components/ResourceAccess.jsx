import React from 'react'
import { BookOpen, Download, LockKeyhole } from 'lucide-react'
import { Link } from 'react-router-dom'

const policies = { public: 'عمومی', members: 'ویژه اعضا', confidential: 'محرمانه' }
const actions = [
  { key: 'online_read', label: 'مطالعه آنلاین', Icon: BookOpen, url: 'online_read_url' },
  { key: 'download', label: 'دانلود', Icon: Download, url: 'download_url' },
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

export default function ResourceAccess({ resource, signedIn }) {
  const policy = resource.access_policy
  if (resource.status === 'draft' || resource.status === 'archived') return null

  // Proposed detail response: access[operation] = { allowed, reason }.
  const items = actions.map(action => {
    const decision = resource.access?.[action.key]
    const href = signedIn && decision?.allowed === true && trustedLink(resource[action.url])
    return { ...action, href, reason: decision?.allowed === false ? decision.reason : null }
  })
  const needsPlan = items.some(item => item.reason === 'subscription_required')
  const needsPermission = items.some(item => item.reason === 'permission_required')
  const unavailable = items.filter(item => !item.href && !['subscription_required', 'permission_required'].includes(item.reason))

  return (
    <section aria-label="دسترسی به منبع" className="mt-5 space-y-3 text-sm leading-6 text-slate-700 dark:text-slate-200">
      <h2 className="flex items-center gap-2 font-bold">
        <LockKeyhole size={16} aria-hidden="true" />
        {policies[policy] || 'دسترسی به منبع'}
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {items.map(({ key, href, Icon, label }) => {
          const content = <><Icon size={17} aria-hidden="true" />{label}</>
          return href
            ? <a key={key} href={href} className={key === 'download' ? 'glass-btn-secondary' : 'glass-btn-primary'}>{content}</a>
            : <button key={key} type="button" disabled className="glass-btn-secondary px-1">{content}</button>
        })}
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
