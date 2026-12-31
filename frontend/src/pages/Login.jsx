import AuthLayout from '../components/AuthLayout'
import useFormFocus from '../hooks/useFormFocus'
import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useState } from 'react'
import { toPersianDigits } from '../utils/digits'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, LogIn, Lock, User, AlertCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const Login = () => {
  const [formRef, focusAfterRender] = useFormFocus()
  const [formData, setFormData] = useState({
    username: '',
    password: '',
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [loginError, setLoginError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const [lock, setLock] = useState(null)
  const [remaining, setRemaining] = useState(0)
  const locked = remaining > 0 && lock?.identifier === formData.username.trim().toLowerCase()
  useEffect(() => {
    if (!lock) return
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((lock.until - Date.now()) / 1000))
      setRemaining(seconds)
      if (!seconds) setLock(null)
    }, 1000)
    return () => clearInterval(timer)
  }, [lock])

  const { login } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()

  const handleChange = (e) => {
    const { name, value } = e.target
    setLoginError('')
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))

    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({
        ...prev,
        [name]: '',
      }))
    }
  }

  const validateForm = () => {
    const errors = {}
    if (!formData.username.trim()) {
      errors.username = 'وارد کردن نام کاربری یا ایمیل الزامی است.'
    }
    if (!formData.password) {
      errors.password = 'وارد کردن رمز عبور الزامی است.'
    }
    return errors
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (isLoading || locked) return
    setLoginError('')

    const clientErrors = validateForm()
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      focusAfterRender()
      return
    }

    setIsLoading(true)
    const result = await login(formData.username.trim(), formData.password)
    setIsLoading(false)

    if (result.retryAfter) {
      setLock({ identifier: formData.username.trim().toLowerCase(), until: Date.now() + result.retryAfter * 1000 })
      setRemaining(result.retryAfter)
      setFormData(prev => ({ ...prev, password: '' }))
    } else if (result.success) {
      const from = state?.from
      const allowed = /^\/(?:dashboard(?:\/[\w-]+)*|create-resource|resources(?:\/\d+)?|my-library(?:\/(?:favorites|profile))?|subscriptions)\/?(?:[?#].*)?$/
      navigate(typeof from === 'string' && allowed.test(from) ? from : '/', { replace: true })
    } else {
      setLoginError(result.message || 'نام کاربری، ایمیل یا رمز عبور نادرست است.')
    }
  }

  const getInputClass = (fieldName, extraPadding = 'pr-11') => `
    w-full px-4 py-3 ${extraPadding} text-sm rounded-xl transition-all shadow-xs focus:outline-none font-medium
    ${
      fieldErrors[fieldName]
        ? 'bg-rose-50 dark:bg-rose-500/10 border-2 border-rose-500 text-slate-900 dark:text-white focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
        : 'bg-white dark:bg-slate-900/70 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-600 dark:placeholder:text-slate-400 focus:border-indigo-600 dark:focus:border-cyan-400 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-cyan-400/40'
    }
  `

  return (
    <AuthLayout title="ورود به حساب کاربری">
      {/* Form */}
      <form ref={formRef} onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Username / Email */}
        <div>
          <label htmlFor="login-username" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
            نام کاربری یا ایمیل <span className="text-indigo-700 dark:text-cyan-300">*</span>
          </label>
          <div className="relative">
            <input
              type="text"
              id="login-username"
              name="username"
              required
              autoComplete="username"
              aria-invalid={Boolean(fieldErrors.username)}
              aria-describedby={fieldErrors.username ? 'login-username-error' : undefined}
              value={formData.username}
              onChange={handleChange}
              dir="ltr"
              className={`${getInputClass('username', 'pr-11 pl-4 text-left')} font-mono`}
            />
            <User className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
          </div>
          {fieldErrors.username && (
            <p id="login-username-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{fieldErrors.username}</span>
            </p>
          )}
        </div>

        {/* Password with Forgot Password link */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="login-password" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              رمز عبور <span className="text-indigo-700 dark:text-cyan-300">*</span>
            </label>
            <Link
              to="/forgot-password"
              className="text-xs text-indigo-700 dark:text-cyan-300 hover:underline font-semibold cursor-pointer"
            >
              فراموشی رمز عبور؟
            </Link>
          </div>

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              id="login-password"
              name="password"
              required
              autoComplete="current-password"
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
              value={formData.password}
              onChange={handleChange}
              dir="ltr"
              className={`${getInputClass('password', 'pr-11 pl-11 text-left')} font-mono`}
            />
            <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
            <button
              type="button"
              aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
              onClick={() => setShowPassword(!showPassword)}
              className="absolute left-1 top-1/2 -translate-y-1/2 grid size-11 place-items-center text-slate-600 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {fieldErrors.password && (
            <p id="login-password-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{fieldErrors.password}</span>
            </p>
          )}
        </div>

        {locked && (
          <div className="rounded-xl bg-amber-50 px-3 py-3 text-sm leading-6 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
            <p role="alert">پس از ۵ بار ورود رمز اشتباه، ورود به این حساب برای ۵ دقیقه بسته شد.</p>
            زمان باقی‌مانده <bdi dir="ltr" role="timer" className="font-bold tabular-nums">
              {toPersianDigits(String(Math.floor(remaining / 60)).padStart(2, '0') + ':' + String(remaining % 60).padStart(2, '0'))}
            </bdi>
          </div>
        )}
        {loginError && (
          <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {loginError}
          </p>
        )}
        <button
          type="submit"
          disabled={isLoading || locked}
          className="w-full py-3.5 mt-2 rounded-xl glass-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed text-sm font-bold"
        >
          {isLoading ? (
            <><LoadingDots inline /><span className="sr-only">در حال پردازش…</span></>
          ) : (
            <>
              <LogIn className="w-4 h-4" />
              <span>ورود به سامانه</span>
            </>
          )}
        </button>
      </form>

      {/* Footer */}
      <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-white/10 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
          هنوز حساب کاربری ندارید؟{' '}
          <Link to="/register" className="text-indigo-700 dark:text-cyan-300 hover:underline font-bold">
            عضویت در کتابخانه
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default Login
