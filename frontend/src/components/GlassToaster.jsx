import React from 'react'
import { CircleCheck, CircleAlert, Info, X } from 'lucide-react'
import toast, { Toaster, resolveValue } from 'react-hot-toast'

const tones = {
  success: [CircleCheck, 'text-emerald-700 dark:text-emerald-300'],
  error: [CircleAlert, 'text-rose-700 dark:text-rose-300'],
  blank: [Info, 'text-indigo-700 dark:text-cyan-300'],
}

function Notice({ item }) {
  const [Icon, color] = tones[item.type] ?? tones.blank
  return (
    <div dir="rtl" data-visible={item.visible}
      className={'glass-notice relative flex w-[min(26rem,calc(100vw-2rem))] items-center gap-3 overflow-hidden rounded-2xl border border-white/80 bg-white/95 p-3 shadow-xl shadow-indigo-950/15 backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/95 ' + color}>
      <Icon aria-hidden="true" size={23} className="shrink-0" />
      <div {...item.ariaProps} className="min-w-0 flex-1 break-words text-sm font-semibold leading-6 text-slate-900 dark:text-slate-100">
        {resolveValue(item.message, item)}
      </div>
      <button type="button" aria-label="بستن پیام" onClick={() => toast.dismiss(item.id)}
        className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10">
        <X size={18} />
      </button>
      {Number.isFinite(item.duration) && <span aria-hidden="true" className="notice-time absolute inset-x-0 bottom-0 h-[3px] origin-right bg-current"
        style={{ animationDuration: item.duration + 'ms' }} />}
    </div>
  )
}

export default function GlassToaster() {
  return (
    <Toaster position="top-center" toastOptions={{ duration: 3500, error: { duration: 5000 } }}>
      {item => <Notice item={item} />}
    </Toaster>
  )
}
