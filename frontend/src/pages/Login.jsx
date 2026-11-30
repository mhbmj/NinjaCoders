import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, Eye, EyeOff, LogIn, Lock, User, AlertCircle, X, Mail } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'

const Login = () => {
  const [formData, setFormData] = useState({
    username: '',
    password: '',
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  // استیت مودال فراموشی رمز عبور
  const [showForgotModal, setShowForgotModal] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [isSendingForgot, setIsSendingForgot] = useState(false)

  const { login } = useAuth()
  const navigate = useNavigate()

  const handleChange = (e) => {
    const { name, value } = e.target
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

    const clientErrors = validateForm()
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      return
    }

    setIsLoading(true)
    const result = await login(formData.username.trim(), formData.password)
    setIsLoading(false)

    if (result.success) {
      navigate('/')
    } else {
      setFieldErrors({
        username: 'نام کاربری یا رمز عبور نادرست است.',
        password: 'نام کاربری یا رمز عبور نادرست است.',
      })
    }
  }

  // ارسال درخواست بازیابی رمز عبور
  const handleForgotPassword = (e) => {
    e.preventDefault()
    if (!forgotEmail.trim()) {
      toast.error('لطفاً آدرس ایمیل خود را وارد نمایید.')
      return
    }

    setIsSendingForgot(true)
    setTimeout(() => {
      setIsSendingForgot(false)
      setShowForgotModal(false)
      setForgotEmail('')
      toast.success('دستورالعمل بازیابی رمز عبور به ایمیل شما ارسال گردید.')
    }, 1000)
  }

  const getInputClass = (fieldName, extraPadding = 'pr-11') => `
    w-full px-4 py-3 ${extraPadding} text-sm rounded-xl transition-all shadow-xs focus:outline-none font-medium
    ${
      fieldErrors[fieldName]
        ? 'bg-rose-50 dark:bg-rose-500/10 border-2 border-rose-500 text-slate-900 dark:text-white focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
        : 'bg-white dark:bg-slate-900/70 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-cyan-400 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-cyan-400/40'
    }
  `

  return (
    <div className="min-h-[calc(100vh-6rem)] flex items-center justify-center p-4 relative">
      <div className="w-full max-w-md glass-card p-8 sm:p-10 !rounded-3xl relative overflow-hidden">
        {/* Glow ambient background inside card */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 dark:bg-blue-500/15 rounded-full blur-[70px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-indigo-500/10 dark:bg-cyan-500/10 rounded-full blur-[70px] pointer-events-none" />

        <div className="relative z-10">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex w-13 h-13 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1.5px] shadow-lg shadow-blue-500/20 mb-4">
              <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[14px] flex items-center justify-center text-blue-600 dark:text-cyan-300 backdrop-blur-md">
                <BookOpen className="w-6 h-6" />
              </div>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">ورود به حساب کاربری</h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1.5 font-medium">
              جهت دسترسی به کاتالوگ و منابع کتابخانه وارد شوید
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* Username / Email */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                نام کاربری یا ایمیل <span className="text-blue-600 dark:text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  name="username"
                  value={formData.username}
                  onChange={handleChange}
                  dir="ltr"
                  className={`${getInputClass('username', 'pr-11 pl-4 text-left')} font-mono`}
                />
                <User className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
              </div>
              {fieldErrors.username && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.username}</span>
                </p>
              )}
            </div>

            {/* Password with Forgot Password link */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  رمز عبور <span className="text-blue-600 dark:text-cyan-400">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(true)}
                  className="text-xs text-blue-600 dark:text-cyan-400 hover:underline font-semibold cursor-pointer"
                >
                  فراموشی رمز عبور؟
                </button>
              </div>

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  dir="ltr"
                  className={`${getInputClass('password', 'pr-11 pl-11 text-left')} font-mono`}
                />
                <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute left-4 top-3.5 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.password}</span>
                </p>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 mt-2 rounded-xl glass-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed text-sm font-bold"
            >
              {isLoading ? (
                <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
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
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              هنوز حساب کاربری ندارید؟{' '}
              <Link to="/register" className="text-blue-600 dark:text-cyan-400 hover:underline font-bold">
                عضویت در کتابخانه
              </Link>
            </p>
          </div>
        </div>
      </div>

      {/* ======================= مودال فراموشی رمز عبور ======================= */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm glass-card p-6 !rounded-3xl border border-white/80 dark:border-white/20 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200/80 dark:border-white/10">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">بازیابی رمز عبور</h3>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 mb-4 leading-relaxed font-medium">
              آدرس ایمیل سازمانی خود را وارد نمایید تا دستورالعمل تنظیم مجدد رمز برای شما ارسال شود.
            </p>

            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="relative">
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  dir="ltr"
                  required
                  placeholder="name@example.com"
                  className="w-full px-4 py-2.5 pr-10 text-sm rounded-xl bg-white dark:bg-slate-900/80 border border-slate-300 dark:border-white/20 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-cyan-400 font-mono"
                />
                <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={isSendingForgot}
                  className="px-5 py-2 text-xs font-bold rounded-xl glass-btn-primary"
                >
                  {isSendingForgot ? 'در حال ارسال...' : 'ارسال لینک'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Login
