import React from 'react'
import LibraryArtwork from './LibraryArtwork'

export default function AuthLayout({ title, step, children }) {
  return (
    <div dir="rtl" className="mx-auto max-w-4xl px-4 py-4 sm:px-6 lg:py-10">
      <div className="glass-card mx-auto grid max-w-lg overflow-hidden md:max-w-none md:grid-cols-[minmax(0,1.35fr)_1fr]">
        <div className="min-w-0 self-center px-5 py-7 text-slate-900 dark:text-slate-100 sm:p-9 lg:p-11">
          <div className="mb-7">
            {step && (
              <div role="progressbar" aria-label="مراحل ثبت‌نام" aria-valuemin={1} aria-valuemax={2} aria-valuenow={step}
                className="mb-5 flex items-center gap-3 text-xs font-bold text-indigo-700 dark:text-cyan-300">
                مرحله {step === 1 ? '۱' : '۲'} از ۲
                {[1, 2].map(n => <span key={n} className={`h-1 flex-1 rounded-full ${step >= n ? 'bg-indigo-600 dark:bg-cyan-300' : 'bg-slate-200 dark:bg-slate-700'}`} />)}
              </div>
            )}
            <h1 className="text-xl font-black leading-relaxed sm:text-2xl">{title}</h1>
          </div>
          {children}
        </div>
        <div aria-hidden="true" className="hidden place-items-center bg-[#172a45] px-6 py-10 md:grid">
          <LibraryArtwork />
        </div>
      </div>
    </div>
  )
}
