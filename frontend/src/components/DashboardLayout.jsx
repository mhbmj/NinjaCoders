import React, { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom'
import { CreditCard, KeyRound, LayoutDashboard, Library, PanelRight, Plus, Users } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const links = [
  ['/dashboard', 'پیشخوان', LayoutDashboard],
  ['/dashboard/resources', 'مدیریت منابع', Library],
]
const adminTools = [
  ['مدیریت اشتراک‌ها', CreditCard],
  ['مجوزهای دسترسی', KeyRound],
]
const item = 'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium'

function PanelMenu() {
  const { isAdmin } = useAuth()
  const [expanded, setExpanded] = useState(() => !window.matchMedia?.('(max-width: 1023px)').matches)
  return (
    <aside className={expanded ? 'glass-card p-3 lg:sticky lg:top-28 lg:w-64' : 'glass-card p-3 lg:sticky lg:top-28 lg:w-[4.5rem]'}>
      <div className="flex items-center justify-between">
        <span className={expanded ? 'px-3 font-bold' : 'px-3 font-bold lg:hidden'}>منوی پنل</span>
        <button type="button" aria-controls="panel-links" aria-expanded={expanded}
          aria-label={expanded ? 'جمع کردن منو' : 'باز کردن منوی پنل'}
          onClick={() => setExpanded(!expanded)}
          className="grid size-12 place-items-center rounded-xl text-indigo-700 hover:bg-indigo-50 dark:text-cyan-300 dark:hover:bg-slate-800">
          <PanelRight size={20} />
        </button>
      </div>
      <nav id="panel-links" aria-label="منوی پنل" className={expanded ? 'mt-3 space-y-1' : 'mt-3 hidden space-y-1 lg:block'}>
        {links.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/dashboard'} title={label} aria-label={label}
            className={({ isActive }) => item + (isActive
              ? ' bg-indigo-600 text-white shadow-sm dark:bg-cyan-300 dark:text-slate-950'
              : ' hover:bg-indigo-50 dark:hover:bg-slate-800')}>
            <Icon size={20} aria-hidden="true" />
            {expanded && label}
          </NavLink>
        ))}
        {isAdmin && (
          <div className="!mt-4 border-t border-slate-200 pt-4 dark:border-white/10">
            <NavLink to="/dashboard/users" aria-label="مدیریت کاربران" title="مدیریت کاربران"
              className={({ isActive }) => item + (isActive
                ? ' bg-indigo-600 text-white dark:bg-cyan-300 dark:text-slate-950'
                : ' hover:bg-indigo-50 dark:hover:bg-slate-800')}>
              <Users size={20} aria-hidden="true" />
              {expanded && 'مدیریت کاربران'}
            </NavLink>
            {adminTools.map(([label, Icon]) => (
              <button key={label} type="button" disabled title={label + ' (به‌زودی)'} aria-label={label + ' (به‌زودی)'}
                className={item + ' text-slate-600 dark:text-slate-300'}>
                <Icon size={20} aria-hidden="true" />
                {expanded && <><span>{label}</span><span className="ms-auto rounded-lg bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800">به‌زودی</span></>}
              </button>
            ))}
          </div>
        )}
      </nav>
    </aside>
  )
}

export default function DashboardLayout() {
  const { pathname } = useLocation()
  const overview = useMatch('/dashboard')
  const { isAdmin } = useAuth()
  return (
    <div dir="rtl" className="mx-auto max-w-7xl px-3 py-3 text-slate-900 dark:text-slate-100 sm:px-6 lg:px-8">
      {overview && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black sm:text-3xl">{isAdmin ? 'پنل مدیر' : 'پنل کتابدار'}</h1>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/dashboard/resources/new" className="inline-flex min-h-11 items-center rounded-xl border border-indigo-300 px-4 text-sm font-bold text-indigo-800 dark:text-cyan-200">پیش‌نویس جدید</Link>
            <Link to="/create-resource" className="glass-btn-primary inline-flex min-h-11 items-center gap-2 px-4 py-2 text-sm">
              <Plus size={18} />افزودن منبع
            </Link>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <PanelMenu key={pathname} />
        <div className="min-w-0 flex-1"><Outlet /></div>
      </div>
    </div>
  )
}
