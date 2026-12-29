import React from 'react'

export default function LoadingDots({ label = 'در حال بارگذاری…', inline = false, className = '' }) {
  const dots = (
    <span aria-hidden="true" dir="ltr" className={'loading-dots inline-flex shrink-0 items-center align-middle ' +
      (inline ? 'gap-1 text-[6px]' : 'gap-2 text-[10px] text-indigo-600 dark:text-cyan-300')}>
      <span /><span /><span />
    </span>
  )
  if (inline) return dots
  return (
    <span role="status" className={'flex min-h-28 w-full flex-col items-center justify-center gap-3 text-center ' + className}>
      {dots}
      <span className="text-sm font-medium leading-6 text-slate-700 dark:text-slate-200">{label}</span>
    </span>
  )
}
