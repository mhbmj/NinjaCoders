import React from 'react'
import { ChevronLeft, LockKeyhole, Pencil } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { roles, states } from '../utils/accountLabels'

const dots = { active: 'bg-emerald-500', inactive: 'bg-slate-400', blocked: 'bg-rose-500' }
const columns = 'grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_6rem_7rem_7rem]'

export function Identity({ user, self }) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ')
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-indigo-100 text-lg font-bold uppercase text-indigo-800 dark:bg-indigo-400/20 dark:text-indigo-100">
        {(name || user.username || '?').slice(0, 1)}
      </span>
      <span className="min-w-0 text-right">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <bdi className="truncate font-bold">{name || user.username}</bdi>
          {self && <span className="shrink-0 rounded-md bg-indigo-100 px-1.5 py-0.5 text-xs font-bold text-indigo-800 dark:bg-indigo-400/20 dark:text-indigo-100">حساب شما</span>}
        </span>
        <bdi dir="ltr" className="mt-1 block truncate text-right text-xs text-slate-600 dark:text-slate-300">{name ? '@' + user.username : user.email}{name && user.email && <span className="hidden xl:inline"> · {user.email}</span>}</bdi>
      </span>
    </span>
  )
}

export function DirectoryHeader({ action }) {
  return (
    <div className={columns + ' hidden border-y border-slate-200 bg-slate-50/80 px-6 py-3.5 text-sm font-bold text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 sm:grid'}>
      <span>کاربر</span><span>نقش</span><span>وضعیت حساب</span><span>{action}</span>
    </div>
  )
}

export default function UserDirectory({ accounts, select, edit, editing, children }) {
  const { user } = useAuth()
  const isSelf = account => user?.id != null && String(account.id) === String(user.id)
  const own = accounts.find(isSelf) ?? user
  const rows = own?.id != null ? [own, ...accounts.filter(account => !isSelf(account))] : accounts

  return (
    <ul className="divide-y divide-slate-200 text-sm dark:divide-white/10">
      {rows.map(account => {
        const self = isSelf(account)
        const Row = select ? 'button' : 'div'
        const pick = select ? { onClick: () => select(account), 'aria-label': 'انتخاب ' + account.username } : {}
        return (
          <li key={account.id} className={self ? 'bg-indigo-50/70 dark:bg-indigo-400/10' : ''}>
            <Row {...pick} className={columns + ' grid group w-full px-4 py-4 text-right transition-colors hover:bg-indigo-50/80 focus-visible:-outline-offset-2 dark:hover:bg-white/5 sm:px-6'}>
              <Identity user={account} self={self} />
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 pr-14 text-xs text-slate-600 dark:text-slate-300 sm:contents">
                <span>{roles[account.role] || '—'}</span>
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className={'size-2 shrink-0 rounded-full ' + (dots[account.account_status] || 'bg-slate-400')} />
                  <span><span className="sm:hidden">حساب </span>{states[account.account_status] || '—'}</span>
                </span>
              </span>
              <span className="col-start-2 row-span-2 row-start-1 sm:col-auto sm:row-auto">
                {select ? (
                  <span className="flex items-center gap-1 font-bold text-indigo-700 dark:text-cyan-300 sm:justify-between">
                    مدیریت<ChevronLeft size={17} className="motion-safe:transition-transform group-hover:-translate-x-1" />
                  </span>
                ) : self ? (
                  <span title="امکان ویرایش حساب خودتان وجود ندارد" className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <LockKeyhole size={15} />فقط مشاهده
                  </span>
                ) : (
                  <button aria-label={'ویرایش ' + account.username} className="glass-btn-secondary"
                    disabled={editing !== null} onClick={() => edit(account.id)}>
                    <Pencil size={15} />ویرایش
                  </button>
                )}
              </span>
            </Row>
            {editing === account.id && children?.(account)}
          </li>
        )
      })}
    </ul>
  )
}
