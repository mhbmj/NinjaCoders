import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, LogIn, LogOut, UserPlus, PlusCircle, User, Sun, Moon } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const Navbar = () => {
  const { user, isAuthenticated, isLibrarian, role, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  // برچسب گلس نقش کاربر
  const getRoleBadge = (roleName) => {
    switch (roleName) {
      case 'ADMIN':
        return (
          <span className="bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 border border-rose-300/40 dark:border-rose-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            مدیر کل
          </span>
        )
      case 'LIBRARIAN':
        return (
          <span className="bg-blue-500/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 border border-blue-300/40 dark:border-blue-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            کتابدار
          </span>
        )
      case 'RESEARCHER':
        return (
          <span className="bg-purple-500/10 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300 border border-purple-300/40 dark:border-purple-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            پژوهشگر
          </span>
        )
      default:
        return (
          <span className="bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-300/40 dark:border-emerald-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            عضو عادی
          </span>
        )
    }
  }

  return (
    <header className="sticky top-4 z-50 w-full px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto mb-6">
      <div className="glass-panel rounded-2xl sm:rounded-3xl px-3 sm:px-8 min-h-[82px] py-3 flex flex-wrap items-center justify-between gap-2">
        {/* Right Side: Logo & App Name (in RTL, Right is Start) */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-8">
          <Link to="/" className="flex items-center gap-2 sm:gap-4 group">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1.5px] shadow-lg shadow-blue-500/20 group-hover:scale-105 transition-transform duration-300 shrink-0">
              <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[14px] flex items-center justify-center text-blue-600 dark:text-cyan-300 backdrop-blur-md">
                <BookOpen className="w-6 h-6" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-lg sm:text-xl text-slate-900 dark:text-white tracking-tight">
                  کتابخانه دیجیتال
                </span>
                <span className="inline-block w-2 h-2 rounded-full bg-blue-600 dark:bg-cyan-400 animate-pulse"></span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block mt-0.5 font-normal">
                بایگانی و دسترسی هوشمند منابع
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-2">
            <Link
              to="/"
              className="text-sm font-medium text-slate-700 hover:text-blue-600 hover:bg-slate-100/90 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 px-4 py-2.5 rounded-xl transition-all backdrop-blur-md"
            >
              کاتالوگ منابع
            </Link>
          </nav>
        </div>

        {/* Left Side: Theme Switcher & User actions */}
        <div className="flex max-w-full flex-wrap items-center gap-1 sm:gap-3">
          {/* Theme Toggle Button (Sun / Moon) */}
          <button
            onClick={toggleTheme}
            title={isDark ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}
            className="p-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200/80 dark:bg-white/10 dark:hover:bg-white/15 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-amber-300 hover:scale-105 active:scale-95 transition-all cursor-pointer shadow-sm backdrop-blur-md"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5 text-slate-700" />}
          </button>

          {isAuthenticated ? (
            <>
              {isLibrarian && (
                <Link
                  to="/create-resource"
                  aria-label="افزودن منبع جدید"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:hover:bg-blue-500/30 dark:text-blue-200 border border-blue-200 dark:border-blue-400/30 text-sm font-medium backdrop-blur-md transition-all shadow-sm"
                >
                  <PlusCircle className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400" />
                  <span className="hidden sm:inline">افزودن منبع جدید</span>
                </Link>
              )}

              {/* User Profile Badge */}
              <div className="flex min-w-0 max-w-full items-center gap-1 sm:gap-2.5 px-2 sm:px-4 py-2 rounded-xl bg-slate-100/90 dark:bg-white/10 border border-slate-200/90 dark:border-white/15 backdrop-blur-md">
                <User className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                <span className="min-w-0 max-w-28 truncate sm:max-w-48 text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {user?.first_name
                    ? `${user.first_name} ${user.last_name || ''}`.trim()
                    : user?.full_name || user?.username || 'کاربر'}
                </span>
                {getRoleBadge(role)}
              </div>

              {/* Logout */}
              <button
                onClick={handleLogout}
                title="خروج از حساب"
                className="p-2.5 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </>
          ) : (
            <div className="flex max-w-full flex-wrap items-center gap-1 sm:gap-3">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-2 sm:px-5 py-2.5 sm:py-3 rounded-2xl text-slate-700 hover:text-blue-600 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:text-white dark:hover:bg-white/10 text-sm font-medium transition-all whitespace-nowrap"
              >
                <LogIn className="w-4.5 h-4.5" />
                <span>ورود</span>
              </Link>

              <Link
                to="/register"
                className="glass-btn-primary inline-flex items-center justify-center gap-1 sm:gap-2 px-2 sm:px-8 py-2.5 sm:py-3 rounded-2xl text-sm sm:text-base font-semibold shadow-lg shadow-blue-600/25 whitespace-nowrap"
              >
                <UserPlus className="w-5 h-5" />
                <span>عضویت</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

export default Navbar
