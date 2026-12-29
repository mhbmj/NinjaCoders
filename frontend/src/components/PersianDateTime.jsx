import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { toPersianDigits as fa } from '../utils/digits'

const months = 'فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ')
const weekdays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
const persian = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
  year: 'numeric', month: 'numeric', day: 'numeric',
})
const display = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const displayDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  day: 'numeric', month: 'long', year: 'numeric',
})

function parts(date) {
  return Object.fromEntries(persian.formatToParts(date)
    .filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]))
}

// April 1 always falls in Farvardin. Use the browser's Persian calendar for leap years.
function monthStart(year, month) {
  const april = new Date(year + 621, 3, 1, 12)
  const offset = (month - 1) * 30 + Math.min(month - 1, 6)
  april.setDate(2 - parts(april).day + offset)
  return april
}

const invalid = ' glass-field-invalid !border-rose-500 focus:!ring-rose-500/20'
const errorStyle = 'mt-1.5 text-xs font-medium leading-6 text-rose-700 dark:text-rose-300'

function Calendar({ label, value, close, choose, dateOnly, getToday }) {
  const id = useId()
  const [attempted, setAttempted] = useState(false)
  const dialog = useRef(null)
  const [today] = useState(() => getToday ? getToday() : new Date())
  const initial = value || today
  const [selected, setSelected] = useState(() => parts(initial))
  const [time, setTime] = useState(() => initial.toTimeString().slice(0, 5))
  const { year, month, day } = selected
  const first = monthStart(year, month)
  const next = month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1)
  next.setDate(next.getDate() - 1)
  const length = parts(next).day
  const current = parts(today)
  const selectMonth = (y, m) => setSelected({ year: y, month: m, day: null })

  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])

  const missingDay = attempted && !day
  const invalidTime = !dateOnly && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  function apply() {
    setAttempted(true)
    if (!day || invalidTime) return
    const date = new Date(first)
    date.setDate(first.getDate() + day - 1)
    if (!dateOnly) {
      const [hour, minute] = time.split(':').map(Number)
      date.setHours(hour, minute, 0, 0)
    }
    choose(date)
  }

  return createPortal(
    <dialog dir="rtl" ref={dialog} aria-label={'تقویم ' + label} onCancel={close}
      onClick={event => { if (event.target === dialog.current) close() }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[min(24rem,94vw)] overflow-auto rounded-3xl bg-white p-0 text-sm text-slate-900 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">{label}</h2>
          <button type="button" aria-label="بستن تقویم" className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-white/10" onClick={close}><X size={18} /></button>
        </div>
        <div className="flex items-center justify-between gap-1">
          <button type="button" aria-label="ماه قبل" className="p-2" onClick={() => month === 1 ? selectMonth(year - 1, 12) : selectMonth(year, month - 1)}><ChevronRight size={18} /></button>
          <select aria-label="ماه شمسی" className="glass-field min-w-0 !px-1 text-center" value={month} onChange={e => selectMonth(year, Number(e.target.value))}>
            {months.map((text, i) => <option key={text} value={i + 1}>{text}</option>)}
          </select>
          <select aria-label="سال شمسی" className="glass-field min-w-0 !px-1 text-center" value={year} onChange={e => selectMonth(Number(e.target.value), month)}>
            {Array.from({ length: 101 }, (_, i) => year - 50 + i).map(y => <option key={y} value={y}>{fa(y)}</option>)}
          </select>
          <button type="button" aria-label="ماه بعد" className="p-2" onClick={() => month === 12 ? selectMonth(year + 1, 1) : selectMonth(year, month + 1)}><ChevronLeft size={18} /></button>
        </div>
        <div role="group" aria-label="روز ماه" aria-invalid={missingDay} aria-describedby={missingDay ? id + '-day' : undefined}
          className={'grid grid-cols-7 justify-items-center gap-y-1 rounded-xl ' + (missingDay ? 'ring-2 ring-rose-500' : '')}>
          {weekdays.map(text => <span key={text} className="pb-2 text-xs font-bold text-slate-500 dark:text-slate-300">{text}</span>)}
          {Array.from({ length }, (_, i) => {
            const n = i + 1
            const isToday = current.year === year && current.month === month && current.day === n
            return <button key={n} type="button" aria-pressed={day === n} aria-current={isToday ? 'date' : undefined}
              aria-label={fa(n + ' ' + months[month - 1] + ' ' + year)}
              style={i === 0 ? { gridColumnStart: (first.getDay() + 1) % 7 + 1 } : undefined}
              className={'aspect-square w-full max-w-10 rounded-full font-medium ' + (day === n ? 'bg-indigo-700 text-white dark:bg-cyan-300 dark:text-slate-950' : 'hover:bg-indigo-50 aria-[current=date]:ring-1 aria-[current=date]:ring-indigo-400 dark:hover:bg-white/10')}
              onClick={() => setSelected({ year, month, day: n })}>{fa(n)}</button>
          })}
        </div>
        {missingDay && <p role="alert" id={id + '-day'} className={errorStyle}>یک روز از ماه انتخاب کنید.</p>}
        <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-white/10">
          <button type="button" className="font-bold text-indigo-700 dark:text-cyan-300" onClick={() => setSelected(current)}>امروز</button>
          {!dateOnly && <label className="flex items-center gap-3">ساعت<input type="time" dir="ltr" aria-invalid={invalidTime}
            aria-describedby={invalidTime ? id + '-time' : undefined}
            className={'glass-field dark:[color-scheme:dark]' + (invalidTime ? invalid : '')} value={time} onChange={e => setTime(e.target.value)} /></label>}
          {dateOnly && <span aria-live="polite" className="text-slate-600 dark:text-slate-300">
            {day ? fa(day + ' ' + months[month - 1] + ' ' + year) : 'یک روز انتخاب کنید'}
          </span>}
        </div>
        {invalidTime && <p role="alert" id={id + '-time'} className={errorStyle + ' text-left'}>ساعت و دقیقه را کامل وارد کنید.</p>}
        <button type="button" className="glass-btn-primary w-full" onClick={apply}>{dateOnly ? 'انتخاب تاریخ' : 'انتخاب تاریخ و ساعت'}</button>
      </div>
    </dialog>, document.body)
}

export default function PersianDateTime({ label, value, error, onChange, dateOnly = false, required = false, getToday }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const text = value ? (dateOnly ? displayDay : display).format(value) : ''
  return (
    <div className="min-w-0">
      <span className={dateOnly ? 'text-sm font-semibold' : undefined}>{label}</span>
      <div className="relative mt-2">
        <button type="button" aria-label={label + (text ? '، ' + text : '')} aria-haspopup="dialog" aria-expanded={open}
          aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined}
          className={'glass-field flex items-center gap-2 text-right' + (required ? '' : ' pl-10') + (error ? invalid : '')} onClick={() => setOpen(true)}>
          <CalendarDays size={18} className="shrink-0 text-indigo-700 dark:text-cyan-300" />
          {text || (dateOnly ? 'انتخاب تاریخ' : 'انتخاب تاریخ و ساعت')}
        </button>
        {value && !required && <button type="button" aria-label={'پاک کردن ' + label} className="absolute inset-y-0 left-0 px-3" onClick={() => onChange(null)}><X size={16} /></button>}
      </div>
      {error && <p role="alert" id={id} className={errorStyle}>{error}</p>}
      {open && <Calendar label={label} value={value} getToday={getToday} dateOnly={dateOnly} close={close} choose={date => { onChange(date); close() }} />}
    </div>
  )
}
