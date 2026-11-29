import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BookOpen,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  UserPlus,
  AlertCircle,
  Phone,
  ArrowRight,
  Edit2,
  Check,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'

const Register = () => {
  // مرحله فعلی: ۱ = دریافت ایمیل/موبایل، ۲ = اطلاعات تکمیلی و رمز
  const [step, setStep] = useState(1)
  const [authMethod, setAuthMethod] = useState('email') // 'email' | 'phone'

  const [formData, setFormData] = useState({
    identifier: '',
    username: '',
    email: '',
    phone_number: '',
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

  // اعتبارسنجی مرحله اول (ایمیل یا شماره موبایل)
  const handleNextStep = (e) => {
    e.preventDefault()
    const value = formData.identifier.trim()
    const errors = {}

    if (authMethod === 'email') {
      if (!value) {
        errors.identifier = 'وارد کردن آدرس ایمیل الزامی است.'
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        errors.identifier = 'فرمت آدرس ایمیل معتبر نیست (مثال: example@email.com).'
      }
    } else {
      if (!value) {
        errors.identifier = 'وارد کردن شماره موبایل الزامی است.'
      } else if (!/^09\d{9}$/.test(value)) {
        errors.identifier = 'شماره موبایل باید با ۰۹ شروع شده و ۱۱ رقم باشد.'
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    // ذخیره در فیلد مربوطه
    if (authMethod === 'email') {
      setFormData((prev) => ({ ...prev, email: value }))
    } else {
      setFormData((prev) => ({ ...prev, phone_number: value }))
    }

    setFieldErrors({})
    setStep(2)
  }

  // اعتبارسنجی مرحله دوم (اطلاعات تکمیلی و رمز عبور)
  const validateStep2 = () => {
    const errors = {}

    if (!formData.username.trim()) {
      errors.username = 'وارد کردن نام کاربری الزامی است.'
    } else if (!/^[a-zA-Z0-9_]+$/.test(formData.username.trim())) {
      errors.username = 'نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و زیرخط (_) باشد.'
    } else if (formData.username.trim().length < 3) {
      errors.username = 'نام کاربری باید حداقل ۳ کاراکتر باشد.'
    }

    if (!formData.password) {
      errors.password = 'وارد کردن رمز عبور الزامی است.'
    } else if (formData.password.length < 8) {
      errors.password = 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
    }

    if (!formData.confirmPassword) {
      errors.confirmPassword = 'تکرار رمز عبور الزامی است.'
    } else if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = 'تکرار رمز عبور با رمز عبور اصلی مطابقت ندارد.'
    }

    return errors
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    const clientErrors = validateStep2()
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      toast.error('لطفاً خطاهای مشخص‌شده در فرم را اصلاح کنید.')
      return
    }

    setIsLoading(true)
    const result = await register({
      username: formData.username.trim(),
      email: formData.email ? formData.email.trim() : formData.identifier.trim(),
      phone_number: formData.phone_number ? formData.phone_number.trim() : '',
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
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              {step === 1 ? 'ثبت‌نام و ساخت حساب کاربری' : 'تکمیل مشخصات حساب'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1.5 font-medium">
              {step === 1
                ? 'سامانه مدیریت و بایگانی منابع دیجیتال کتابخانه'
                : 'اطلاعات هویتی و رمز عبور خود را وارد نمایید'}
            </p>
          </div>

          {/* ======================= مرحله اول: ایمیل یا شماره موبایل ======================= */}
          {step === 1 && (
            <form onSubmit={handleNextStep} className="space-y-6" noValidate>
              {/* Floating notch input style */}
              <div className="relative pt-2">
                <label className="absolute -top-1.5 right-4 px-2 bg-white dark:bg-slate-900 text-xs font-bold text-teal-600 dark:text-teal-400 rounded-md z-10 border border-teal-200/60 dark:border-teal-500/30">
                  {authMethod === 'email' ? 'ایمیل' : 'شماره موبایل'}
                </label>
                <div className="relative">
                  <input
                    type={authMethod === 'email' ? 'email' : 'tel'}
                    name="identifier"
                    value={formData.identifier}
                    onChange={handleChange}
                    required
                    dir="ltr"
                    placeholder={
                      authMethod === 'email' ? 'example@email.com' : '۰۹*********'
                    }
                    className={`w-full px-4 py-3.5 pr-11 text-sm rounded-xl font-mono transition-all focus:outline-none ${
                      fieldErrors.identifier
                        ? 'border-2 border-rose-500 bg-rose-50/80 dark:bg-rose-500/10 text-slate-900 dark:text-white'
                        : 'border border-teal-500/70 dark:border-teal-400/50 bg-white dark:bg-slate-900/80 text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 dark:focus:border-teal-400'
                    }`}
                  />
                  {authMethod === 'email' ? (
                    <Mail className="w-5 h-5 text-teal-600 dark:text-teal-400 absolute right-3.5 top-3.5" />
                  ) : (
                    <Phone className="w-5 h-5 text-teal-600 dark:text-teal-400 absolute right-3.5 top-3.5" />
                  )}
                </div>
                {fieldErrors.identifier && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-2 flex items-center gap-1 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.identifier}</span>
                  </p>
                )}
              </div>

              {/* دکمه ادامه */}
              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-slate-500 hover:bg-slate-600 text-white font-bold text-sm shadow-md transition-all active:scale-[0.99] cursor-pointer"
              >
                ادامه
              </button>

              {/* تقسیم‌کننده یا */}
              <div className="text-center text-xs text-slate-400 dark:text-slate-500 font-medium my-4">
                یا
              </div>

              {/* انتخاب روش ثبت‌نام و ورود سازمانی */}
              <div className="flex items-center justify-center gap-4 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod(authMethod === 'email' ? 'phone' : 'email')
                    setFormData((prev) => ({ ...prev, identifier: '' }))
                    setFieldErrors({})
                  }}
                  className="text-slate-700 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 underline underline-offset-4 cursor-pointer"
                >
                  {authMethod === 'email' ? 'ثبت‌نام با موبایل' : 'ثبت‌نام با ایمیل'}
                </button>

                <span className="text-slate-300 dark:text-slate-700">|</span>

                <button
                  type="button"
                  onClick={() =>
                    toast('ورود با حساب سازمانی گوگل در فاز بعدی فعال می‌شود.', {
                      icon: 'ℹ️',
                    })
                  }
                  className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  <span>ثبت‌نام با گوگل</span>
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                </button>
              </div>
            </form>
          )}

          {/* ======================= مرحله دوم: اطلاعات هویتی و رمز عبور ======================= */}
          {step === 2 && (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Badge نمایش شناسه مرحله اول با امکان ویرایش */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-teal-50/80 dark:bg-teal-500/10 border border-teal-200/80 dark:border-teal-500/30 text-xs">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span className="text-slate-600 dark:text-slate-300">
                    {authMethod === 'email' ? 'ایمیل:' : 'موبایل:'}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono" dir="ltr">
                    {formData.identifier}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 hover:underline font-semibold cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>ویرایش</span>
                </button>
              </div>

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
                  نام کاربری (حروف انگلیسی) <span className="text-blue-600 dark:text-cyan-400">*</span>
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
                      <span className="text-slate-600 dark:text-slate-400 font-semibold">
                        میزان سختی رمز:
                      </span>
                      <span className={`font-bold ${passwordStrength.textColor}`}>
                        {passwordStrength.label}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-200/90 dark:bg-white/10 rounded-full overflow-hidden p-[0.5px] border border-slate-200 dark:border-white/10">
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
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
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
                    <span>تکمیل و ساخت حساب کاربری</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* Footer */}
          <div className="mt-8 pt-5 border-t border-slate-200/80 dark:border-white/10 text-center">
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              قبلاً عضو شده‌اید؟{' '}
              <Link
                to="/login"
                className="text-blue-600 dark:text-cyan-400 hover:underline font-bold"
              >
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
