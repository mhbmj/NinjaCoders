import React, { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { BookOpen, ChevronDown, CreditCard, LayoutDashboard, Library, LogIn, LogOut, Menu, Moon, Plus, Sun, UserPlus, UserRound, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import HeaderSearch from './HeaderSearch'

const roles = { ADMIN: 'مدیر کل', LIBRARIAN: 'کتابدار', RESEARCHER: 'پژوهشگر', MEMBER: 'عضو عادی' }
const active = 'aria-[current=page]:bg-indigo-100 aria-[current=page]:text-indigo-900 dark:aria-[current=page]:bg-cyan-900 dark:aria-[current=page]:text-cyan-100 '
const action = active + 'inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-slate-100 focus-visible:outline-blue-600 dark:hover:bg-slate-800'
const iconButton = 'grid size-11 shrink-0 place-items-center rounded-xl hover:bg-slate-100 focus-visible:outline-blue-600 dark:hover:bg-slate-800'

export default function Navbar() {
  const { user, role, isAuthenticated, isLibrarian, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const home = location.pathname === '/'
  const [open, setOpen] = useState(false)
  const navigation = useRef(null)
  const trigger = useRef(null)
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.full_name || user?.username || 'کاربر'

  useEffect(() => { setOpen(false) }, [location.key])
  useEffect(() => {
    if (!open) return
    const outside = event => {
      if (!navigation.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false)
    }
    const escape = event => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <header dir="rtl" className="sticky top-2 z-50 mx-auto mb-5 w-full max-w-7xl px-3 sm:top-4 sm:px-6 lg:px-8">
      <div className={(home ? 'home-header ' : '') + 'relative flex h-16 items-center gap-1 sm:gap-2 lg:h-[4.75rem] lg:gap-4 rounded-2xl border border-slate-200/80 bg-white/95 px-2.5 text-slate-800 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/95 dark:text-slate-100 sm:px-4'}>
        <Link to="/" aria-label="کتابخانه دیجیتال" className="flex min-w-0 items-center gap-2 rounded-lg font-bold focus-visible:outline-blue-600">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white"><BookOpen size={22} aria-hidden="true" /></span>
          <span className="truncate">کتابخانه دیجیتال</span>
        </Link>

        {home && <HeaderSearch onActivate={() => setOpen(false)} />}
        <div className="ms-auto flex items-center">
          <button type="button" className={iconButton} onClick={toggleTheme} aria-label={isDark ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}>
            {isDark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <button type="button" ref={trigger}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full lg:ms-2 lg:gap-2 lg:bg-indigo-50 lg:py-1 lg:pe-3 lg:ps-1.5 lg:text-indigo-800 lg:hover:bg-indigo-100 dark:lg:bg-cyan-400/10 dark:lg:text-cyan-200"
            aria-expanded={open} aria-controls="library-navigation"
            aria-label={(isAuthenticated ? name : 'ورود و عضویت') + (open ? '، بستن منو' : '، باز کردن منو')}
            onClick={() => setOpen(!open)}>
              <span className="lg:hidden">{open ? <X size={21} /> : <Menu size={21} />}</span>
              <span className="hidden size-8 place-items-center rounded-full bg-indigo-600 text-sm font-bold text-white lg:grid dark:bg-cyan-300 dark:text-slate-950">
                {isAuthenticated && user?.avatar
                  ? <img src={user.avatar} alt="" className="size-8 rounded-full object-cover" />
                  : isAuthenticated ? name.trim().charAt(0).toUpperCase() : <UserRound size={18} />}
              </span>
              <bdi className="hidden max-w-32 truncate text-sm font-bold lg:block">{isAuthenticated ? name : 'ورود و عضویت'}</bdi>
              <ChevronDown size={16} className={'hidden lg:block motion-safe:transition-transform ' + (open ? 'rotate-180' : '')} />
          </button>
        </div>

        <nav ref={navigation} id="library-navigation" aria-label="ناوبری اصلی" className={`${open ? 'flex' : 'hidden'} absolute inset-x-0 top-full z-10 mt-2 flex-col gap-1 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/95 max-h-[70dvh] overflow-y-auto lg:right-auto lg:w-72`}>
          {isAuthenticated && (
            <div className="flex min-w-0 items-center gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-700 justify-between">
              <span className="flex min-w-0 items-center gap-2">
                {user?.avatar && <img src={user.avatar} alt="" className="size-8 shrink-0 rounded-full object-cover" />}
                <bdi className="max-w-40 truncate text-sm font-semibold">{name}</bdi>
              </span>
              <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-1 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">{roles[role] || 'عضو عادی'}</span>
            </div>
          )}
          <div className="contents">
            {isAuthenticated && <NavLink end to="/my-library" className={action}><BookOpen size={18} aria-hidden="true" />کتابخانه من</NavLink>}
            {isAuthenticated && <NavLink to="/my-library/profile" className={action}><UserRound size={18} aria-hidden="true" />پروفایل من</NavLink>}
            <NavLink to="/resources" className={action}><Library size={18} aria-hidden="true" />کاتالوگ</NavLink>
            <NavLink to="/subscriptions" className={action}><CreditCard size={18} />{isAuthenticated ? 'اشتراک من' : 'طرح‌های اشتراک'}</NavLink>
            {isAuthenticated && isLibrarian && <>
              <NavLink to="/create-resource" className={action}><Plus size={18} />افزودن منبع</NavLink>
              <NavLink to="/dashboard" className={action}><LayoutDashboard size={18} />{role === 'ADMIN' ? 'پنل مدیر' : 'پنل کتابدار'}</NavLink>
            </>}
          </div>
          {isAuthenticated ? (
            <>
              <button type="button" className={action} onClick={() => { logout(); setOpen(false); navigate('/login') }}><LogOut size={18} />خروج از حساب</button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={action}><LogIn size={18} />ورود</NavLink>
              <NavLink to="/register" className={action}><UserPlus size={18} />عضویت</NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
