import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, LogIn, LogOut, UserPlus, PlusCircle, User, Shield } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const Navbar = () => {
  const { user, isAuthenticated, isLibrarian, role, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  // برچسب فارسی نقش کاربر
  const getRoleBadge = (roleName) => {
    switch (roleName) {
      case 'ADMIN':
        return <span className="bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded text-xs font-semibold">مدیر کل</span>
      case 'LIBRARIAN':
        return <span className="bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded text-xs font-semibold">کتابدار</span>
      case 'RESEARCHER':
        return <span className="bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded text-xs font-semibold">پژوهشگر</span>
      default:
        return <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-xs font-semibold">عضو عادی</span>
    }
  }

  return (
    <nav className="bg-white/90 backdrop-blur-md border-b border-slate-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center">
          {/* Logo & App Name */}
          <div className="flex items-center gap-8">
            <Link to="/" className="flex items-center gap-3 group">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm shadow-blue-500/20 group-hover:scale-105 transition-transform">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <span className="font-bold text-lg text-slate-900 block leading-tight">سامانه کتابخانه دیجیتال</span>
                <span className="text-xs text-slate-500 block">پایگاه جامع منابع علمی و کتب</span>
              </div>
            </Link>

            <div className="hidden md:flex items-center gap-4">
              <Link
                to="/"
                className="text-sm font-medium text-slate-600 hover:text-blue-600 px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors"
              >
                کاتالوگ منابع
              </Link>
            </div>
          </div>

          {/* User actions */}
          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <>
                {/* دکمه ثبت کتاب منحصراً برای کتابدار و مدیر */}
                {isLibrarian && (
                  <Link
                    to="/create-resource"
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium text-xs sm:text-sm border border-blue-200 transition-colors"
                  >
                    <PlusCircle className="w-4 h-4 text-blue-600" />
                    <span>افزودن منبع جدید</span>
                  </Link>
                )}

                {/* اطلاعات کاربر و نقش */}
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80">
                  <User className="w-4 h-4 text-slate-400" />
                  <span className="text-xs sm:text-sm font-medium text-slate-700">
                    {user?.full_name || user?.username || 'کاربر'}
                  </span>
                  {getRoleBadge(role)}
                </div>

                {/* دکمه خروج */}
                <button
                  onClick={handleLogout}
                  title="خروج از حساب"
                  className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-slate-700 hover:text-blue-600 hover:bg-slate-50 text-xs sm:text-sm font-medium transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>ورود</span>
                </Link>

                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium shadow-sm shadow-blue-500/20 transition-all active:scale-95"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>ثبت‌نام</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  )
}

export default Navbar
