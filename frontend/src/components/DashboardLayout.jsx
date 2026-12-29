import React, { useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom'
import { ChartNoAxesCombined, History, ChevronDown, CreditCard, FolderOpen, KeyRound, LayoutDashboard, Library, PanelRight, Plus, Users } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const links = [
  ['/dashboard', 'پیشخوان', LayoutDashboard],
  ['/dashboard/resources', 'مدیریت منابع', Library],
  ['/dashboard/collections', 'مجموعه‌ها و برچسب‌ها', FolderOpen],
]
const reports = [
  ['/dashboard/reports', 'گزارش‌های مدیریتی', ChartNoAxesCombined],
  ['/dashboard/audit-logs', 'تاریخچه عملیات', History],
]
const adminLinks = [
  ['/dashboard/users', 'مدیریت کاربران', Users],
  ['/dashboard/subscriptions', 'مدیریت اشتراک‌ها', CreditCard],
  ['/dashboard/permissions', 'مجوزهای دسترسی', KeyRound],
]
function PanelMenu() {
  const { isAdmin } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const trigger = useRef(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const groups = isAdmin ? [links, reports, adminLinks] : [links]
  const currentLabel = groups.flat().find(([to]) => location.pathname === to)?.[1] || 'منوی پنل'

  return (
    <aside onKeyDown={event => {
      if (event.key === 'Escape' && mobileOpen) {
        setMobileOpen(false)
        trigger.current.focus()
      }
    }} className={`glass-card shrink-0 p-2 lg:sticky lg:top-28 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto ${collapsed ? 'lg:w-[4.25rem]' : 'lg:w-64'}`}>
      <button ref={trigger} type="button" aria-controls="panel-links" aria-expanded={mobileOpen}
        aria-label={currentLabel + (mobileOpen ? '، بستن منوی پنل' : '، باز کردن منوی پنل')}
        onClick={() => setMobileOpen(!mobileOpen)}
        className="flex min-h-11 w-full items-center justify-between px-3 text-sm font-bold lg:hidden">
        <span className="flex items-center gap-2"><PanelRight size={18} />{currentLabel}</span>
        <ChevronDown size={18} className={mobileOpen ? 'rotate-180' : ''} />
      </button>
      <div className="hidden items-center justify-between px-1 lg:flex">
        {!collapsed && <span className="pr-3 text-sm font-bold">منوی پنل</span>}
        <button type="button" aria-controls="panel-links" aria-expanded={!collapsed}
          aria-label={collapsed ? 'گسترش منوی پنل' : 'جمع کردن منو'}
          onClick={() => setCollapsed(!collapsed)}
          className="grid size-11 place-items-center rounded-xl text-slate-600 hover:bg-indigo-50 dark:text-slate-300 dark:hover:bg-slate-800">
          <PanelRight size={19} />
        </button>
      </div>
      <nav id="panel-links" aria-label="منوی پنل" className={mobileOpen ? 'mt-2' : 'mt-2 hidden lg:block'}>
        {groups.map((group, index) => (
          <div key={group[0][0]} className="space-y-1 border-t border-stone-200 py-2 dark:border-white/10">
            {index > 0 && <p className={`px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 ${collapsed ? 'lg:hidden' : ''}`}>{index === 1 ? 'آمار و نظارت' : 'مدیریت دسترسی'}</p>}
            {group.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === '/dashboard'} title={label} aria-label={label}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => 'panel-link flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm ' +
                  (collapsed ? 'lg:justify-center ' : '') +
                  (isActive
                    ? 'bg-indigo-50 font-bold text-indigo-800 dark:bg-cyan-300/10 dark:text-cyan-200'
                    : 'font-medium text-slate-700 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
                <Icon size={20} aria-hidden="true" />
                <span className={collapsed ? 'lg:hidden' : ''}>{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  )
}

export default function DashboardLayout() {
  const { pathname } = useLocation()
  const overview = useMatch('/dashboard')
  const content = useRef(null)
  const previous = useRef(pathname)
  useLayoutEffect(() => {
    if (previous.current !== pathname) {
      previous.current = pathname
      content.current.focus()
      content.current.scrollIntoView?.({ block: 'start' })
    }
  }, [pathname])
  const { isAdmin } = useAuth()
  return (
    <div dir="rtl" className="mx-auto max-w-7xl px-3 py-3 text-slate-900 dark:text-slate-100 sm:px-6 lg:px-8">
      {overview && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black sm:text-3xl">{isAdmin ? 'پنل مدیر' : 'پنل کتابدار'}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/dashboard/resources/new" className="glass-btn-secondary">پیش‌نویس جدید</Link>
            <Link to="/create-resource" className="glass-btn-primary">
              <Plus size={18} />افزودن منبع
            </Link>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <PanelMenu />
        <div ref={content} id="panel-content" tabIndex={-1} role="region" aria-label="محتوای پنل"
          key={'content:' + pathname} className="page-enter min-w-0 flex-1"><Outlet /></div>
      </div>
    </div>
  )
}
