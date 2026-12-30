import React, { useId, useLayoutEffect, useRef } from 'react'
import { Archive, Copy, ShieldMinus, Trash2, X } from 'lucide-react'
import LoadingDots from './LoadingDots'

export default function ConfirmDialog({ title, children, action, kind = 'delete', busy, error, onCancel, onConfirm }) {
  const ref = useRef(null)
  const id = useId()
  const caution = kind === 'archive' || kind === 'similar'
  const Icon = { archive: Archive, similar: Copy, revoke: ShieldMinus }[kind] || Trash2
  useLayoutEffect(() => {
    const node = ref.current
    const overflow = document.body.style.overflow
    node.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = overflow
    }
  }, [])

  return (
    <dialog ref={ref} dir="rtl" aria-labelledby={id} aria-describedby={id + '-body'} aria-busy={busy}
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}
      onClick={event => { if (!busy && event.target === ref.current) onCancel() }}
      className="confirm-dialog fixed inset-0 m-auto w-[min(26rem,92vw)] rounded-3xl border border-white/80 bg-white/95 p-0 text-right text-slate-950 shadow-2xl backdrop-blur-xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:border-white/15 dark:bg-slate-900/95 dark:text-white">
      <div className="space-y-5 p-6">
        <div className="flex items-center gap-3">
          <span className={'grid size-11 shrink-0 place-items-center rounded-2xl ' + (caution
            ? 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200'
            : 'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-200')}>
            <Icon size={22} />
          </span>
          <h2 id={id} className="flex-1 text-lg font-black">{title}</h2>
          <button type="button" disabled={busy} onClick={onCancel} aria-label="بستن پنجره"
            className="grid size-10 place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"><X size={19} /></button>
        </div>
        <p id={id + '-body'} className="break-words text-sm leading-7 text-slate-700 dark:text-slate-200">{children}</p>
        {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        <div className="grid grid-cols-2 gap-3 text-sm font-bold">
          <button type="button" disabled={busy} onClick={onCancel} className="glass-btn-secondary">انصراف</button>
          <button type="button" onClick={onConfirm} disabled={busy}
            className={caution ? 'glass-btn-primary' : 'glass-btn-danger'}>
            {busy ? <><LoadingDots inline /> در حال انجام…</> : action}
          </button>
        </div>
      </div>
    </dialog>
  )
}
