import React from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { BookOpen, CreditCard, Heart, UserRound } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import LoadingDots from './LoadingDots'

const links = [
  ['/my-library/profile', 'پروفایل من', UserRound],
  ['/my-library', 'کتابخانه من', BookOpen],
  ['/my-library/favorites', 'علاقه‌مندی‌ها', Heart],
  ['/subscriptions', 'اشتراک من', CreditCard],
]

function AccountPanel({ user }) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username
  return <aside aria-label="حساب کاربری" className="min-w-0 overflow-hidden rounded-3xl border border-stone-200 bg-white p-2 shadow-sm dark:border-white/10 dark:bg-slate-900 lg:sticky lg:top-28 lg:p-3">
    <div className="flex items-center gap-3 border-b border-stone-100 px-2 pb-3 pt-1.5 dark:border-white/10 lg:flex-col lg:gap-4 lg:pb-6 lg:pt-5 lg:text-center">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-indigo-100 font-black text-indigo-800 ring-4 ring-indigo-50 dark:bg-indigo-500/30 dark:text-indigo-100 dark:ring-white/10 lg:size-20 lg:text-3xl" aria-hidden="true">
        {user.avatar ? <img src={user.avatar} alt="" className="size-full rounded-full object-cover" /> : name?.charAt(0).toUpperCase()}
      </span>
      <bdi className="min-w-0 max-w-full truncate text-sm font-extrabold lg:whitespace-normal lg:text-lg lg:leading-8 lg:[overflow-wrap:anywhere]">{name}</bdi>
    </div>
    <nav aria-label="ناوبری حساب کاربری" className="mt-2 grid grid-cols-2 gap-1 min-[370px]:grid-cols-4 lg:mt-3 lg:grid-cols-1 lg:gap-1.5">
      {links.map(([path, label, Icon]) => <NavLink key={path} to={path} end
        className="group flex min-h-11 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 aria-[current=page]:bg-indigo-50 aria-[current=page]:font-extrabold aria-[current=page]:text-indigo-800 dark:text-slate-300 dark:hover:bg-white/5 dark:aria-[current=page]:bg-cyan-300/10 dark:aria-[current=page]:text-cyan-200 sm:flex-row sm:gap-2 sm:text-sm lg:min-h-12 lg:justify-start lg:gap-3 lg:px-4">
        <Icon size={20} aria-hidden="true" />
        {label}
        <span className="ms-auto hidden size-1.5 rounded-full bg-current lg:group-aria-[current=page]:block" aria-hidden="true" />
      </NavLink>)}
    </nav>
  </aside>
}

export default function AccountLayout() {
  const { user, isAuthenticated, loading } = useAuth()
  // Subscription plans are also a public page.
  if (loading) return <LoadingDots label="در حال بررسی حساب…" />
  if (!isAuthenticated || !user) return <Outlet />
  return <div dir="rtl" className="mx-auto grid max-w-7xl items-start gap-4 px-3 pt-1 text-slate-900 dark:text-slate-100 sm:gap-6 sm:px-6 sm:pt-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:px-8 xl:grid-cols-[15rem_minmax(0,1fr)]">
    <AccountPanel user={user} />
    <div className="min-w-0"><Outlet /></div>
  </div>
}
