import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, Eye, EyeOff, Lock, Mail, User, UserPlus, AlertCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'

const Register = () => {
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    first_name: '',
    last_name: '',
    password: '',
    confirmPassword: '',
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const { register } = useAuth()
  const navigate = useNavigate()

  // سنجش میزان سختی و قدرت رمز عبور
  const getPasswordStrength = (pass) => {
    if (!pass) return null

    let score = 0
    if (pass.length >= 8) score += 1
    if (pass.length >= 10) score += 1
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1
    if (/[0-9]/.test(pass)) score += 1
    if (/[^A-Za-z0-9]/.test(pass)) score += 1

    if (score <= 1) {
      return {
        label: 'خیلی ضعیف',
        textColor: 'text-rose-600 dark:text-rose-400',
        barColor: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.5)]',
        width: '25%',
      }
    }
    if (score === 2) {
      return {
        label: 'متوسط',
        textColor: 'text-amber-600 dark:text-amber-400',
        barColor: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]',
        width: '50%',
      }
    }
    if (score === 3 || score === 4) {
      return {
        label: 'قوی',
        textColor: 'text-blue-600 dark:text-cyan-400',
        barColor: 'bg-blue-600 dark:bg-cyan-500 shadow-[0_0_8px_rgba(37,99,235,0.5)]',
        width: '75%',
      }
    }
    return {
      label: 'بسیار قوی',
      textColor: 'text-emerald-600 dark:text-emerald-400',
      barColor: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]',
      width: '100%',
    }
  }

  const passwordStrength = getPasswordStrength(formData.password)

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

  // اعتبارسنجی دقیق کلاینت
  const validateForm = () => {
    const errors = {}

    // اعتبارسنجی نام کاربری
    if (!formData.username.trim()) {
      errors.username = 'وارد کردن نام کاربری الزامی است.'
    } else if (!/^[a-zA-Z0-9_]+$/.test(formData.username.trim())) {
      errors.username = 'نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و زیرخط (_) باشد.'
    } else if (formData.username.trim().length < 3) {
      errors.username = 'نام کاربری باید حداقل ۳ کاراکتر باشد.'
    }

    // اعتبارسنجی ایمیل
    if (!formData.email.trim()) {
      errors.email = 'وارد کردن آدرس ایمیل الزامی است.'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errors.email = 'فرمت آدرس ایمیل وارد شده معتبر نیست (مثال: user@example.com).'
    }

    // اعتبارسنجی رمز عبور
    if (!formData.password) {
      errors.password = 'وارد کردن رمز عبور الزامی است.'
    } else if (formData.password.length < 8) {
      errors.password = 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
    }

    // تطابق تکرار رمز عبور
    if (!formData.confirmPassword) {
      errors.confirmPassword = 'تکرار رمز عبور الزامی است.'
    } else if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = 'تکرار رمز عبور با رمز عبور اصلی مطابقت ندارد.'
    }

    return errors
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    const clientErrors = validateForm()
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      toast.error('لطفاً خطاهای مشخص‌شده در فرم را اصلاح کنید.')
      return
    }

    setIsLoading(true)
    const result = await register({
      username: formData.username.trim(),
      email: formData.email.trim(),
      first_name: formData.first_name.trim(),
      last_name: formData.last_name.trim(),
      password: formData.password,
    })
    setIsLoading(false)

    if (result.success) {
      navigate('/login')
    } else if (result.fieldErrors && typeof result.fieldErrors === 'object') {
      const serverErrors = {}
      Object.entries(result.fieldErrors).forEach(([key, val]) => {
        serverErrors[key] = Array.isArray(val) ? val[0] : val
      })
      setFieldErrors(serverErrors)
    }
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
    <div className="min-h-[calc(100vh-6rem)] flex items-center justify-center p-4 py-8">
      <div className="w-full max-w-md glass-card p-8 sm:p-10 !rounded-3xl relative overflow-hidden">
        {/* Glow ambient background inside card */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 dark:bg-indigo-500/15 rounded-full blur-[70px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-indigo-500/10 dark:bg-purple-500/10 rounded-full blur-[70px] pointer-events-none" />

        <div className="relative z-10">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex w-13 h-13 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1.5px] shadow-lg shadow-blue-500/20 mb-4">
              <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[14px] flex items-center justify-center text-blue-600 dark:text-cyan-300 backdrop-blur-md">
                <BookOpen className="w-6 h-6" />
              </div>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">ثبت‌نام کاربر جدید</h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1.5 font-medium">
              برای مطالعه و دسترسی به کتب، حساب کاربری بسازید
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* First Name & Last Name (Side by Side) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                  نام
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="first_name"
                    value={formData.first_name}
                    onChange={handleChange}
                    className={getInputClass('first_name', 'pr-10')}
                  />
                  <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
                </div>
                {fieldErrors.first_name && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.first_name}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                  نام خانوادگی
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="last_name"
                    value={formData.last_name}
                    onChange={handleChange}
                    className={getInputClass('last_name', 'pr-10')}
                  />
                  <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
                </div>
                {fieldErrors.last_name && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.last_name}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Username */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                نام کاربری (فقط انگلیسی) <span className="text-blue-600 dark:text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  name="username"
                  value={formData.username}
                  onChange={handleChange}
                  required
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

            {/* Email */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                آدرس ایمیل <span className="text-blue-600 dark:text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  dir="ltr"
                  placeholder="name@example.com"
                  className={`${getInputClass('email', 'pr-11 pl-4 text-left')} font-mono`}
                />
                <Mail className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
              </div>
              {fieldErrors.email && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.email}</span>
                </p>
              )}
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                رمز عبور (حداقل ۸ کاراکتر) <span className="text-blue-600 dark:text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  required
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

              {/* Password Strength Indicator */}
              {passwordStrength && (
                <div className="mt-2.5 space-y-1.5 px-0.5">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-slate-600 dark:text-slate-400 font-semibold">میزان سختی رمز:</span>
                    <span className={`font-bold ${passwordStrength.textColor}`}>
                      {passwordStrength.label}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-200/90 dark:bg-white/10 rounded-full overflow-hidden p-[1px] border border-slate-200 dark:border-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ease-out ${passwordStrength.barColor}`}
                      style={{ width: passwordStrength.width }}
                    />
                  </div>
                </div>
              )}

              {fieldErrors.password && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.password}</span>
                </p>
              )}
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                تکرار رمز عبور <span className="text-blue-600 dark:text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                  dir="ltr"
                  className={`${getInputClass('confirmPassword', 'pr-11 pl-11 text-left')} font-mono`}
                />
                <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute left-4 top-3.5 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.confirmPassword}</span>
                </p>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 mt-4 glass-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed text-sm font-bold"
            >
              {isLoading ? (
                <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>ثبت‌نام در سامانه</span>
                </>
              )}
            </button>
          </form>

          {/* Footer */}
          <div className="mt-8 pt-5 border-t border-slate-200/80 dark:border-white/10 text-center">
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              قبلاً عضو شده‌اید؟{' '}
              <Link to="/login" className="text-blue-600 dark:text-cyan-400 hover:underline font-bold">
                ورود به حساب
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Register
