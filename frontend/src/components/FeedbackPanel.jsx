import React from 'react'
import { CircleAlert, LockKeyhole, RefreshCw, SearchX } from 'lucide-react'

const variants = {
  empty: [SearchX, 'bg-indigo-50 text-indigo-800 dark:bg-cyan-400/10 dark:text-cyan-200'],
  forbidden: [LockKeyhole, 'bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200'],
  error: [CircleAlert, 'bg-rose-50 text-rose-800 dark:bg-rose-400/10 dark:text-rose-200'],
}

export default function FeedbackPanel({ kind = 'empty', message, detail, onRetry, heading = false, children }) {
  const Title = heading ? 'h1' : 'p'
  const [Icon, tint] = variants[kind]
  return (
    <div className="flex min-w-0 flex-col items-center gap-3 rounded-2xl border border-slate-200/90 bg-white/60 px-4 py-6 text-center dark:border-white/10 dark:bg-slate-900/50 sm:py-8">
      <span className={'grid size-11 place-items-center rounded-2xl ' + tint}>
        <Icon size={23} aria-hidden="true" />
      </span>
      <div role={kind === 'empty' ? 'status' : 'alert'} className="max-w-prose break-words text-sm leading-7">
        <Title className={'font-bold text-slate-900 dark:text-slate-100' + (heading ? ' text-lg' : '')}>{message}</Title>
        {detail && <p className="mt-1 text-slate-700 dark:text-slate-300">{detail}</p>}
      </div>
      {kind === 'error' && onRetry && (
        <button type="button" className="glass-btn-secondary" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" />تلاش دوباره
        </button>
      )}
      {children}
    </div>
  )
}
