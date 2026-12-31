import React, { useId, useRef, useState } from 'react'
import {
  Ban, BookOpen, CalendarCheck, CalendarClock, ChevronDown, Download,
  Eye, FileText, UserRound, UserRoundCheck, UserRoundMinus, UsersRound,
} from 'lucide-react'
import { toPersianDigits } from '../utils/digits'

const operations = { view_metadata: FileText, preview: Eye, online_read: BookOpen, download: Download }
const statuses = {
  active: ['فعال', 'bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300'],
  revoked: ['لغوشده', 'bg-rose-50 text-rose-800 dark:bg-rose-400/10 dark:text-rose-300'],
  scheduled: ['زمان‌بندی‌شده', 'bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200'],
  expired: ['منقضی', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'],
  inactive: ['غیرفعال', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'],
}

function statusOf(row) {
  if (row.revoked_at) return 'revoked'
  if (row.status in statuses) return row.status
  if (!row.is_active) return 'inactive'
  if (row.end_date && Date.parse(row.end_date) <= Date.now()) return 'expired'
  return Date.parse(row.start_date) > Date.now() ? 'scheduled' : 'active'
}

const day = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long', timeZone: 'Asia/Tehran' })
const clock = new Intl.DateTimeFormat('fa-IR', { timeStyle: 'short', timeZone: 'Asia/Tehran', hour12: false })

function Timestamp({ value }) {
  const date = new Date(value)
  return <time dateTime={value} className="inline-flex flex-wrap items-center gap-x-2">
    <span>{day.format(date)}</span>
    <span className="whitespace-nowrap text-slate-500 dark:text-slate-300">ساعت <bdi>{clock.format(date)}</bdi></span>
  </time>
}

function Detail({ icon: Icon, label, children }) {
  return <div className="min-w-0 space-y-1">
    <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
      <Icon aria-hidden="true" size={15} />{label}
    </dt>
    <dd className="text-sm font-semibold leading-6 [overflow-wrap:anywhere]">{children}</dd>
  </div>
}

export default function PermissionRow({ row, operation, busy, onRevoke }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const trigger = useRef(null)
  const group = row.group || row.group_id
  const collection = row.collection || row.collection_id
  const recipient = group || row.user
  const target = collection || row.resource
  const who = group ? 'گروه' : 'کاربر'
  const what = collection ? 'مجموعه' : 'منبع'
  const whoId = recipient?.id ?? row.group_id ?? row.user_id ?? recipient
  const whatId = target?.id ?? row.collection_id ?? row.resource_id ?? target
  const name = recipient?.username || recipient?.name || who + ' ' + toPersianDigits(whoId)
  const title = target?.title || what + ' ' + toPersianDigits(whatId)
  const Recipient = group ? UsersRound : UserRound
  const Operation = operations[row.permission_type] ?? FileText
  const status = statusOf(row)
  const [label, tone] = statuses[status]
  const canRevoke = status === 'active' || status === 'scheduled'

  return <article className={'rounded-2xl border transition-colors ' + (open
    ? 'border-indigo-200 bg-indigo-50/40 dark:border-cyan-300/30 dark:bg-cyan-300/5'
    : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-white/10 dark:bg-slate-800/50 dark:hover:border-cyan-300/40')}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-2 rounded-2xl p-3 text-right text-sm focus-visible:outline-offset-2 sm:gap-x-4 sm:p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto_auto]">
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-50 text-indigo-700 dark:bg-cyan-300/10 dark:text-cyan-200">
          <Recipient size={18} aria-hidden="true" />
        </span>
        <span className="sr-only">{who}</span>
        <bdi className="truncate font-bold">{name}</bdi>
      </span>
      <span className="col-span-3 row-start-2 flex min-w-0 items-center gap-2 text-xs leading-6 sm:text-sm md:col-span-1 md:row-start-auto">
        <span className="flex shrink-0 items-center gap-1.5 font-semibold text-indigo-700 dark:text-cyan-200">
          <Operation aria-hidden="true" size={16} />{operation}
        </span>
        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-slate-200 dark:bg-white/20" />
        <bdi className="truncate font-medium text-slate-700 dark:text-slate-200">{title}</bdi>
      </span>
      <span className={'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold leading-5 ' + tone}>
        <span className="size-1.5 rounded-full bg-current" />{label}
      </span>
      <ChevronDown size={18} aria-hidden="true" className={'text-slate-500 motion-safe:transition-transform dark:text-slate-300 ' + (open ? 'rotate-180' : '')} />
    </button>
    <div id={id} hidden={!open}>
      {open && <div className="mx-3 space-y-4 border-t border-indigo-100 py-4 dark:border-white/10 sm:mx-5">
        <p className="text-sm leading-7 [overflow-wrap:anywhere]">
          {who} <bdi className="font-bold">{name}</bdi> <span className="text-xs text-slate-500 dark:text-slate-300">(شناسهٔ {toPersianDigits(whoId)})</span>
          <span className="mx-2 text-slate-400">·</span>
          {what} <bdi className="font-bold">{title}</bdi> <span className="text-xs text-slate-500 dark:text-slate-300">(شناسهٔ {toPersianDigits(whatId)})</span>
        </p>
        <dl className="grid gap-4 sm:grid-cols-2 sm:gap-x-8">
          <Detail icon={CalendarCheck} label="شروع اعتبار"><Timestamp value={row.start_date} /></Detail>
          <Detail icon={CalendarClock} label="پایان اعتبار">{row.end_date ? <Timestamp value={row.end_date} /> : 'بدون انقضا'}</Detail>
          <Detail icon={UserRoundCheck} label="اعطاکننده"><bdi>{row.granted_by?.username || 'ثبت نشده'}</bdi></Detail>
          <Detail icon={CalendarCheck} label="زمان ثبت">{row.created_at ? <Timestamp value={row.created_at} /> : 'ثبت نشده'}</Detail>
          {status === 'revoked' && <>
            <Detail icon={UserRoundMinus} label="لغوکننده"><bdi>{row.revoked_by?.username || 'ثبت نشده'}</bdi></Detail>
            <Detail icon={Ban} label="زمان لغو">{row.revoked_at ? <Timestamp value={row.revoked_at} /> : 'ثبت نشده'}</Detail>
          </>}
        </dl>
        {canRevoke && <div className="flex justify-end">
          <button type="button" disabled={busy} onClick={() => onRevoke(trigger.current)}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-300/30 dark:bg-rose-400/5 dark:text-rose-300 dark:hover:bg-rose-400/15 sm:w-auto">
            <Ban aria-hidden="true" size={16} />لغو مجوز
          </button>
        </div>}
      </div>}
    </div>
  </article>
}
