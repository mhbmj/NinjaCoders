import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { ShieldAlert, LogIn, ArrowRight } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

/**
 * محافظت از مسیرها بر اساس نقش کاربر (TASK-FE-05).
 * - کاربر مهمان → هدایت به /login همراه با مسیر بازگشت
 * - کاربر بدون نقش مجاز → صفحه «دسترسی غیرمجاز» (بدون حلقه ریدایرکت)
 * - تا پایان اعتبارسنجی اولیه توکن → نمایش اسپینر
 */
const ProtectedRoute = ({ allowedRoles = [], children }) => {
  const { isAuthenticated, role, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 flex flex-col items-center gap-4">
        <div className="w-11 h-11 rounded-full border-[3px] border-blue-600/25 border-t-blue-600 dark:border-cyan-400/25 dark:border-t-cyan-400 animate-spin" />
        <p className="text-sm text-slate-500 dark:text-slate-400">در حال بررسی سطح دسترسی...</p>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (!allowedRoles.includes(role)) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="glass-card p-10 sm:p-12 text-center max-w-lg mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200/80 dark:bg-rose-500/10 dark:border-rose-400/30 flex items-center justify-center text-rose-600 dark:text-rose-300 mx-auto mb-5 shadow-sm backdrop-blur-xl">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mb-2">
            دسترسی به این بخش مجاز نیست
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-7">
            {allowedRoles.includes('LIBRARIAN') ? 'این بخش مخصوص کتابدار و مدیر کل است.' : 'این بخش مخصوص مدیر کل است.'}{' '}
            برای دریافت این دسترسی با مدیر سامانه تماس بگیرید.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/resources"
              className="glass-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <ArrowRight className="w-4 h-4" />
              <span>بازگشت به کاتالوگ</span>
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-medium text-slate-700 hover:text-blue-600 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:text-white dark:hover:bg-white/10 border border-slate-200/90 dark:border-white/15 transition-all"
            >
              <LogIn className="w-4 h-4" />
              <span>ورود با حساب دیگر</span>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return children
}

export default ProtectedRoute
