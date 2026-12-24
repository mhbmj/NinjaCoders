import React from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, CircleAlert, LockKeyhole, SearchX } from 'lucide-react'

export default function ResourceListFeedback({ status, onRetry, onFirstPage, onClear, management = false }) {
  const forbidden = status === 403
  const missingPage = status === 404 && onFirstPage
  const Icon = forbidden ? LockKeyhole : missingPage ? BookOpen : onClear ? SearchX : CircleAlert
  let message = 'دریافت منابع ناموفق بود. دوباره تلاش کنید.'
  let action = <button type="button" className="glass-btn-secondary" onClick={onRetry}>تلاش دوباره</button>

  if (forbidden) {
    message = management ? 'اجازه مدیریت منابع را ندارید.' : 'اجازه مشاهده این فهرست را ندارید.'
    action = management
      ? <Link className="glass-btn-secondary" to="/dashboard">بازگشت به پیشخوان</Link>
      : <Link className="glass-btn-secondary" to="/">بازگشت به صفحه اصلی</Link>
  } else if (missingPage) {
    message = 'این صفحه از فهرست دیگر در دسترس نیست.'
    action = <button type="button" className="glass-btn-secondary" onClick={onFirstPage}>بازگشت به صفحه اول فهرست</button>
  } else if (onClear) {
    message = 'منبعی برای این جست‌وجو پیدا نشد.'
    action = <button type="button" className="glass-btn-secondary" onClick={onClear}>نمایش همه منابع</button>
  }

  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 px-4 py-10 text-center dark:border-white/10">
      <Icon aria-hidden="true" size={30} className="text-indigo-700 dark:text-cyan-300" />
      <p role={onClear ? 'status' : 'alert'} className="text-sm font-bold leading-7 text-slate-800 dark:text-slate-100">{message}</p>
      {action}
    </div>
  )
}
