import React from 'react'
import { Link } from 'react-router-dom'
import FeedbackPanel from './FeedbackPanel'

export default function ResourceListFeedback({ status, onRetry, onFirstPage, onClear, management = false }) {
  const forbidden = status === 403
  const missingPage = status === 404 && onFirstPage
  let message = 'دریافت منابع ناموفق بود. دوباره تلاش کنید.'
  let action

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
    <FeedbackPanel kind={forbidden ? 'forbidden' : onClear ? 'empty' : 'error'}
      message={message} onRetry={action ? undefined : onRetry}>
      {action}
    </FeedbackPanel>
  )
}
