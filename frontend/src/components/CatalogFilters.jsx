import React, { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { readFilters } from '../api/catalog'
import useLookupOptions from '../hooks/useLookupOptions'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'
import { LANGUAGE_OPTIONS } from '../utils/resourceValidation'

const labels = {
  category: 'دسته‌بندی', tag: 'برچسب', collection: 'مجموعه', language: 'زبان',
  file_type: 'قالب فایل', access_policy: 'نوع دسترسی', sort: 'مرتب‌سازی',
  calendar_type: 'نوع تقویم', year_from: 'از سال', year_to: 'تا سال',
}
const fixedOptions = {
  language: Object.fromEntries(LANGUAGE_OPTIONS.map(({ value, label }) => [value, label])),
  file_type: { pdf: 'PDF', epub: 'EPUB' },
  access_policy: { public: 'عمومی', members: 'اعضا', confidential: 'محرمانه' },
  calendar_type: { jalali: 'شمسی', gregorian: 'میلادی' },
  sort: { relevance: 'مرتبط‌ترین', title: 'عنوان', publication_date: 'تاریخ انتشار', created_at: 'تاریخ ثبت' },
}

function useChoices(path) {
  const [rows, status] = useLookupOptions(path)
  return {
    options: Object.fromEntries(rows.map(row => [row.id, row.name || row.title])),
    status,
  }
}

function Drawer({ children, close }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = overflow
    }
  }, [])
  return (
    <dialog ref={dialog} aria-label="فیلترهای کاتالوگ" dir="rtl" onCancel={close}
      onClick={event => { if (event.target === dialog.current) close() }}
      className="catalog-drawer fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(92vw,26rem)] bg-white/95 p-0 text-slate-900 backdrop-blur-xl backdrop:bg-slate-950/50 dark:bg-slate-900/95 dark:text-white">
      {children}
    </dialog>
  )
}

function FilterForm({ filters, lookups, close, apply }) {
  const [values, setValues] = useState({ calendar_type: 'jalali', ...filters })
  const [error, setError] = useState('')

  function change(event) {
    const { name, value } = event.target
    setValues(current => ({ ...current, [name]: toAsciiDigits(value) }))
    setError('')
  }

  function submit(event) {
    event.preventDefault()
    const { year_from: from, year_to: to } = values
    if ([from, to].some(year => year && !/^[1-9][0-9]{3}$/.test(year))) {
      setError('سال انتشار را با چهار رقم وارد کنید.')
      return
    }
    if (from && to && Number(from) > Number(to)) {
      setError('سال شروع باید کوچک‌تر یا مساوی سال پایان باشد.')
      return
    }
    const selected = Object.fromEntries(Object.entries(values).filter(([, value]) => value))
    if (!from && !to) delete selected.calendar_type
    apply(selected)
  }

  return (
    <form onSubmit={submit} className="flex h-full flex-col text-sm text-slate-900 dark:text-slate-100">
      <div className="flex items-center justify-between gap-3 px-5 pt-4 md:px-7">
        <h2 className="text-lg font-bold">جست‌وجوی پیشرفته</h2>
        <button type="button" onClick={close} aria-label="بستن فیلترها" className="grid size-11 place-items-center rounded-xl hover:bg-slate-200/60 dark:hover:bg-white/10">
          <X size={20} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 md:px-7">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          {Object.entries(labels).map(([name, label]) => {
            const lookup = lookups[name]
            const choices = lookup?.options ?? fixedOptions[name]
            const unavailable = lookup && !Object.keys(choices).length
            const year = name === 'year_from' || name === 'year_to'
            return (
              <div key={name} className={year ? 'min-w-0' : 'col-span-2 min-w-0 md:col-span-1'}>
                <label htmlFor={name} className="mb-2 block font-semibold">{label}</label>
                {year ? (
                  <input id={name} name={name} inputMode="numeric" autoComplete="off"
                    aria-invalid={Boolean(error)} aria-describedby={error ? 'year-error' : undefined}
                    className={`glass-field h-12 ${error ? 'glass-field-invalid' : ''}`}
                    value={toPersianDigits(values[name] || '')} onChange={change} />
                ) : (
                  <select id={name} name={name} className="glass-field h-12 truncate disabled:opacity-70"
                    value={values[name] || ''} disabled={unavailable} onChange={change}>
                    {name !== 'calendar_type' && (
                      <option value="">{unavailable ? (lookup.status === 'loading' ? 'در حال دریافت…' : 'فعلاً در دسترس نیست') : name === 'sort' ? 'پیش‌فرض' : 'همه'}</option>
                    )}
                    {values[name] && !choices[values[name]] && <option value={values[name]}>{toPersianDigits(values[name])}</option>}
                    {Object.entries(choices).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
                  </select>
                )}
              </div>
            )
          })}
        </div>
        {error && <p id="year-error" role="alert" className="mt-4 font-medium text-rose-700 dark:text-rose-300">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 px-5 py-4 dark:border-white/10 md:px-7">
        <button type="button" onClick={() => apply({})} className="min-h-11 font-semibold text-blue-700 dark:text-cyan-300">پاک کردن فیلترها</button>
        <button className="glass-btn-primary min-h-11 px-5">اعمال فیلترها</button>
      </div>
    </form>
  )
}

export default function CatalogFilters({ params, open, close, apply }) {
  const filters = readFilters(params)
  const lookups = {
    category: useChoices('/categories/'),
    tag: useChoices('/tags/'),
    collection: useChoices('/collections/'),
  }
  const [mobile, setMobile] = useState(() => window.matchMedia?.('(max-width: 767px)').matches ?? false)
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 767px)')
    const resize = () => setMobile(media.matches)
    media?.addEventListener('change', resize)
    return () => media?.removeEventListener('change', resize)
  }, [])
  const form = <FilterForm key={JSON.stringify(filters)} filters={filters} lookups={lookups} close={close} apply={apply} />
  const chips = Object.entries(filters).filter(([key]) => key !== 'calendar_type')
  return (
    <div dir="rtl" id="catalog-filters">
      {open && (mobile ? <Drawer close={close}>{form}</Drawer> : (
        <section className="glass-card catalog-panel mb-6">{form}</section>
      ))}
      {chips.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-sm text-blue-800 dark:text-cyan-200">
          {chips.map(([key, value]) => {
            const text = lookups[key]?.options[value] || fixedOptions[key]?.[value] || toPersianDigits(value)
            const calendar = key.startsWith('year_') ? fixedOptions.calendar_type[filters.calendar_type] : ''
            const label = [labels[key], text, calendar].filter(Boolean).join(' ')
            return (
              <button key={key} aria-label={`حذف ${label}`} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-blue-100 px-4 dark:bg-cyan-950" onClick={() => {
                const next = { ...filters }
                delete next[key]
                if (!next.year_from && !next.year_to) delete next.calendar_type
                apply(next, true)
              }}>
                {label}<X size={15} aria-hidden="true" />
              </button>
            )
          })}
          {!open && <button className="min-h-11 px-3 font-semibold" onClick={() => apply({}, true)}>پاک کردن فیلترها</button>}
        </div>
      )}
    </div>
  )
}
