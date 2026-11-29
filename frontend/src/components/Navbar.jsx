import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, LogIn, LogOut, UserPlus, PlusCircle, User } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const Navbar = () => {
  const { user, isAuthenticated, isLibrarian, role, logout } = useAuth()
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
          <span className="bg-rose-500/15 text-rose-300 border border-rose-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            مدیر کل
          </span>
        )
      case 'LIBRARIAN':
        return (
          <span className="bg-blue-500/15 text-blue-300 border border-blue-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            کتابدار
          </span>
        )
      case 'RESEARCHER':
        return (
          <span className="bg-purple-500/15 text-purple-300 border border-purple-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            پژوهشگر
          </span>
        )
      default:
        return (
          <span className="bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 px-2.5 py-0.5 rounded-full text-xs font-semibold backdrop-blur-md">
            عضو عادی
          </span>
        )
    }
  }

  return (
    <header className="sticky top-4 z-50 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto mb-6">
      <div className="glass-panel rounded-2xl sm:rounded-3xl px-6 sm:px-8 min-h-[82px] py-3.5 flex items-center justify-between !bg-slate-900/50 !border-white/15 !shadow-[0_20px_45px_-12px_rgba(0,0,0,0.6),inset_0_1px_1px_0_rgba(255,255,255,0.25)]">
        {/* Right Side: Logo & App Name (in RTL, Right is Start) */}
        <div className="flex items-center gap-6 sm:gap-8">
          <Link to="/" className="flex items-center gap-4 group">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1.5px] shadow-lg shadow-blue-500/30 group-hover:scale-105 transition-transform duration-300 shrink-0">
              <div className="w-full h-full bg-slate-950/85 rounded-[14px] flex items-center justify-center text-cyan-300 backdrop-blur-md">
                <BookOpen className="w-6 h-6" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-lg sm:text-xl text-white tracking-tight">
                  کتابخانه دیجیتال
                </span>
                <span className="inline-block w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
              </div>
              <span className="text-xs text-slate-400 hidden sm:block mt-0.5 font-normal">
                بایگانی و دسترسی هوشمند منابع
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-2">
            <Link
              to="/"
              className="text-sm font-medium text-slate-300 hover:text-white px-4 py-2.5 rounded-xl hover:bg-white/10 transition-all backdrop-blur-md"
            >
              کاتالوگ منابع
            </Link>
          </nav>
        </div>

        {/* Left Side: User actions & Auth Buttons */}
        <div className="flex items-center gap-3.5">
          {isAuthenticated ? (
            <>
              {isLibrarian && (
                <Link
                  to="/create-resource"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 text-blue-200 border border-blue-400/30 text-sm font-medium backdrop-blur-md transition-all shadow-sm"
                >
                  <PlusCircle className="w-4.5 h-4.5 text-blue-400" />
                  <span className="hidden sm:inline">افزودن منبع جدید</span>
                </Link>
              )}

              {/* User Profile Badge */}
              <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-white/10 border border-white/15 backdrop-blur-md">
                <User className="w-4 h-4 text-slate-300" />
                <span className="text-sm font-medium text-slate-200">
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
                className="p-2.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-5 py-2.5 sm:py-3 rounded-2xl text-slate-200 hover:text-white hover:bg-white/10 text-sm font-medium transition-all whitespace-nowrap"
              >
                <LogIn className="w-4.5 h-4.5" />
                <span>ورود</span>
              </Link>

              <Link
                to="/register"
                className="glass-btn-primary inline-flex items-center justify-center gap-2 px-6 sm:px-8 py-2.5 sm:py-3 rounded-2xl text-sm sm:text-base font-semibold shadow-lg shadow-blue-600/30 whitespace-nowrap"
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
