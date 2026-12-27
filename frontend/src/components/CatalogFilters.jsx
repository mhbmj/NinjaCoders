import React, { useEffect, useRef, useState } from 'react'
import { ChevronLeft, SlidersHorizontal, X } from 'lucide-react'
import { multiFilterKeys, readFilters } from '../api/catalog'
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

function FilterSheet({ children, close }) {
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
    <dialog id="catalog-filters" ref={dialog} aria-label="فیلترهای کاتالوگ" dir="rtl" onCancel={close}
      onClick={event => { if (event.target === dialog.current) close() }}
      className="catalog-sheet fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 h-[88dvh] max-h-[48rem] w-full max-w-2xl overflow-hidden rounded-t-3xl bg-white p-0 text-slate-900 backdrop:bg-slate-950/50 dark:bg-slate-900 dark:text-white">
      {children}
    </dialog>
  )
}

function dateError(from, to) {
  return [from, to].some(year => year && !/^[1-9][0-9]{3}$/.test(year))
    ? 'سال انتشار را با چهار رقم وارد کنید.'
    : from && to && Number(from) > Number(to) ? 'سال شروع باید کوچک‌تر یا مساوی سال پایان باشد.' : ''
}

function removeOption(filters, key, value) {
  const next = { ...filters }
  const remaining = multiFilterKeys.includes(key) ? filters[key].filter(item => item !== value) : []
  if (remaining.length) next[key] = remaining
  else delete next[key]
  if (!next.year_from && !next.year_to) delete next.calendar_type
  return next
}

function FilterForm({ sidebar, filters, lookups, close, apply }) {
  const [expanded, setExpanded] = useState(null)
  const [draft, setDraft] = useState(null)
  const values = { calendar_type: 'jalali', ...filters, ...draft }
  const { year_from: from, year_to: to } = values
  const error = dateError(from, to)

  function change(event) {
    const { name, value, checked } = event.target
    if (!value || !checked) {
      apply(removeOption(filters, name, value))
      return
    }
    const selected = multiFilterKeys.includes(name) ? [...(filters[name] || []), value] : value
    apply({ ...filters, [name]: selected })
  }

  function changeDate(event) {
    const { name, value } = event.target
    const dates = { year_from: from, year_to: to, calendar_type: values.calendar_type, [name]: toAsciiDigits(value) }
    const { year_from, year_to } = dates
    if (dateError(year_from, year_to)) {
      setDraft(dates)
      return
    }
    const hasYears = year_from || year_to
    setDraft(hasYears ? null : { calendar_type: dates.calendar_type })
    if (!hasYears && !filters.year_from && !filters.year_to) return

    const next = { ...filters, ...dates }
    if (!year_from) delete next.year_from
    if (!year_to) delete next.year_to
    if (!hasYears) delete next.calendar_type
    apply(next)
  }

  return (
    <div className="flex h-full flex-col text-sm text-slate-900 dark:text-slate-100">
      {!sidebar && <span aria-hidden="true" className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600" />}
      <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-5 py-2 dark:border-white/10 lg:py-3">
        {sidebar ? <SlidersHorizontal size={19} aria-hidden="true" className="text-indigo-700 dark:text-cyan-300" /> :
          <button type="button" onClick={close} aria-label="بستن فیلترها" className="grid size-11 place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10">
            <X size={21} />
          </button>}
        <h2 className="text-lg font-bold">فیلترها</h2>
        <button type="button" onClick={() => {
          setDraft(null)
          apply({})
        }} className="mr-auto min-h-11 text-xs font-semibold hover:underline text-blue-700 dark:text-cyan-300">پاک کردن فیلترها</button>
      </div>
      <div className="min-h-0 flex-1 divide-y divide-slate-200 overflow-y-auto overscroll-contain px-5 pb-[env(safe-area-inset-bottom)] lg:pb-0 dark:divide-white/10">
        {Object.keys(labels).filter(name => !name.startsWith('year_')).map(name => {
          const lookup = lookups[name]
          const choices = lookup?.options ?? fixedOptions[name]
          const isDate = name === 'calendar_type'
          const label = isDate ? 'سال انتشار' : labels[name]
          const multiple = multiFilterKeys.includes(name)
          const value = values[name] || ''
          const selected = multiple ? filters[name] || [] : [value]
          const summary = isDate
            ? ['year_from', 'year_to'].filter(key => values[key]).map(key => labels[key] + ' ' + toPersianDigits(values[key])).join(' ')
            : multiple ? (selected.length ? toPersianDigits(selected.length) + ' انتخاب' : '')
            : choices[value] || toPersianDigits(value)
          const isOpen = expanded === name
          const unavailable = lookup && !Object.keys(choices).length
          const options = Object.entries(choices)
          for (const id of selected) {
            if (id && !Object.hasOwn(choices, id)) options.unshift([id, toPersianDigits(id)])
          }
          if (name === 'sort') options.unshift(['', 'پیش‌فرض'])
          return (
            <div key={name}>
              <button type="button" aria-expanded={isOpen} aria-controls={'options-' + name}
                onClick={() => setExpanded(isOpen ? null : name)}
                className="flex min-h-14 w-full items-center gap-3 py-3 text-right font-semibold text-slate-700 hover:text-indigo-700 focus-visible:-outline-offset-2 dark:text-slate-200 dark:hover:text-cyan-300">
                {label}
                <span aria-hidden="true" className="mr-auto truncate text-xs text-indigo-700 dark:text-cyan-300">{summary}</span>
                <ChevronLeft size={18} aria-hidden="true" className={`shrink-0 motion-safe:transition-transform ${isOpen ? '-rotate-90' : ''}`} />
              </button>
              <div id={'options-' + name} hidden={!isOpen} className="pb-3">
                {unavailable && <p role="status" className="py-2 text-xs text-slate-600 dark:text-slate-300">
                  {lookup.status === 'loading' ? 'در حال دریافت…' : lookup.status === 'unavailable' ? 'این فیلتر در حال توسعه است.' : 'فعلاً گزینه‌ای در دسترس نیست.'}
                </p>}
                <div role={multiple ? 'group' : 'radiogroup'} aria-label={labels[name]} className={isDate ? 'flex gap-4' : 'lg:max-h-80 lg:overflow-y-auto'}>
                  {options.map(([id, title]) => (
                    <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-100 has-[:checked]:font-bold has-[:checked]:text-indigo-700 dark:hover:bg-white/5 dark:has-[:checked]:text-cyan-300">
                      <input type={multiple ? 'checkbox' : 'radio'} name={name} value={id} checked={selected.includes(id)} onChange={isDate ? changeDate : change}
                        className="size-4 shrink-0 accent-indigo-700 dark:accent-cyan-300" />
                      <span className="break-words">{title}</span>
                    </label>
                  ))}
                </div>
                {isDate && <div className="mt-2 grid grid-cols-2 gap-3">
                  {['year_from', 'year_to'].map(key => (
                    <label key={key} className="text-xs font-semibold">{labels[key]}
                      <input name={key} inputMode="numeric" autoComplete="off"
                        aria-invalid={Boolean(error)} aria-describedby={error ? 'year-error' : undefined}
                        className={`glass-field mt-2 h-11 ${error ? 'glass-field-invalid' : ''}`}
                        value={toPersianDigits(values[key] || '')} onChange={changeDate} />
                    </label>
                  ))}
                </div>}
                {isDate && error && <p id="year-error" role="alert" className="mt-3 text-rose-700 dark:text-rose-300">{error}</p>}
              </div>
            </div>
          )
        })}
      </div>
      {!sidebar && <div className="shrink-0 border-t p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] dark:border-white/10">
        <button type="button" className="glass-btn-primary w-full" disabled={Boolean(error)} onClick={close}>
          نمایش نتایج
        </button>
      </div>}
    </div>
  )
}

function FilterLayout({ params, sidebar, open, close, apply, children }) {
  const filters = readFilters(params)
  const lookups = {
    category: useChoices('/categories/'),
    tag: useChoices('/tags/'),
    collection: useChoices('/collections/'),
  }
  const form = <FilterForm sidebar={sidebar} filters={filters} lookups={lookups} close={close} apply={apply} />
  const chips = Object.entries(filters)
    .filter(([key]) => key !== 'calendar_type')
    .flatMap(([key, value]) => [value].flat().map(item => [key, item]))
  return (
    <div dir="rtl" className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      {sidebar ? (
        <aside aria-label="جست‌وجوی پیشرفته" className="glass-card catalog-panel">
          {form}
        </aside>
      ) : open && <FilterSheet close={close}>{form}</FilterSheet>}
      <div className="min-w-0">
        {chips.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2 text-sm text-stone-700 dark:text-stone-100">
            {chips.map(([key, value]) => {
              const text = lookups[key]?.options[value] || fixedOptions[key]?.[value] || toPersianDigits(value)
              const calendar = key.startsWith('year_') ? fixedOptions.calendar_type[filters.calendar_type] : ''
              const label = [labels[key], text, calendar].filter(Boolean).join(' ')
              return (
                <button key={key + '-' + value} aria-label={`حذف ${label}`} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-blue-300 bg-blue-50 px-4 text-blue-800 shadow-sm transition-colors hover:border-blue-400 hover:bg-blue-100 dark:border-blue-400/50 dark:bg-blue-500/25 dark:text-blue-100 dark:hover:bg-blue-500/35"
                  onClick={() => apply(removeOption(filters, key, value))}>
                  {label}<X size={15} aria-hidden="true" />
                </button>
              )
            })}
            {!open && !sidebar && <button className="min-h-11 px-3 font-semibold" onClick={() => apply({})}>پاک کردن فیلترها</button>}
          </div>
        )}
        {children}
      </div>
    </div>
  )
}

export default function CatalogFilters(props) {
  if (!props.sidebar && !props.open && !Object.keys(readFilters(props.params)).length) return props.children
  return <FilterLayout {...props} />
}
