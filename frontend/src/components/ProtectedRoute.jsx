import LoadingDots from './LoadingDots'
import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { LogIn, ArrowRight } from 'lucide-react'
import FeedbackPanel from './FeedbackPanel'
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
        <LoadingDots label="در حال بررسی سطح دسترسی…" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />
  }

  if (!allowedRoles.includes(role)) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="mx-auto max-w-lg">
          <FeedbackPanel kind="forbidden" heading message="دسترسی به این بخش مجاز نیست"
            detail={(allowedRoles.includes('LIBRARIAN') ? 'این بخش مخصوص کتابدار و مدیر کل است.' : 'این بخش مخصوص مدیر کل است.') +
              ' برای دریافت این دسترسی با مدیر سامانه تماس بگیرید.'}>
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
          </FeedbackPanel>
        </div>
      </div>
    )
  }

  return children
}

export default ProtectedRoute
