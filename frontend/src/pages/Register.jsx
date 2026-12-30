import { passwordRuleError } from '../utils/passwordRules'
import AuthLayout from '../components/AuthLayout'
import useFormFocus from '../hooks/useFormFocus'
import ActionIcon from '../components/ActionIcon'
import LoadingDots from '../components/LoadingDots'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'
import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  UserPlus,
  AlertCircle,
  Phone,
  Check,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'

function emailError(value) {
  if (!value) return 'وارد کردن آدرس ایمیل الزامی است.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'فرمت آدرس ایمیل معتبر نیست (مثال: example@email.com).'
}

const Register = () => {
  const [formRef, focusAfterRender] = useFormFocus()
  // مرحله فعلی: ۱ = دریافت ایمیل/موبایل، ۲ = اطلاعات تکمیلی و رمز
  const [step, setStep] = useState(1)
  const [authMethod, setAuthMethod] = useState('email') // 'email' | 'phone'

  const [formData, setFormData] = useState({
    identifier: '',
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
    if ([...pass].length >= 8) score += 1
    if ([...pass].length >= 10) score += 1
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1
    if (/\p{Nd}/u.test(pass)) score += 1
    if (/[\p{P}\p{S}]/u.test(pass)) score += 1

    if (passwordRuleError(pass) || score <= 1) {
      return {
        label: 'خیلی ضعیف',
        textColor: 'text-rose-700 dark:text-rose-300',
        barColor: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.5)]',
        width: '25%',
      }
    }
    if (score === 2) {
      return {
        label: 'متوسط',
        textColor: 'text-amber-800 dark:text-amber-300',
        barColor: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]',
        width: '50%',
      }
    }
    if (score === 3 || score === 4) {
      return {
        label: 'قوی',
        textColor: 'text-indigo-700 dark:text-cyan-300',
        barColor: 'bg-blue-600 dark:bg-cyan-500 shadow-[0_0_8px_rgba(37,99,235,0.5)]',
        width: '75%',
      }
    }
    return {
      label: 'بسیار قوی',
      textColor: 'text-emerald-800 dark:text-emerald-300',
      barColor: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]',
      width: '100%',
    }
  }

  const passwordStrength = getPasswordStrength(formData.password)

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'identifier' && authMethod === 'phone' ? toAsciiDigits(value) : value,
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
      const error = emailError(value)
      if (error) errors.identifier = error
    } else {
      if (!value) {
        errors.identifier = 'وارد کردن شماره موبایل الزامی است.'
      } else if (!/^09\d{9}$/.test(value)) {
        errors.identifier = 'شماره موبایل باید با ۰۹ شروع شده و ۱۱ رقم باشد.'
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      focusAfterRender()
      return
    }

    setFieldErrors({})
    setStep(2)
    focusAfterRender(authMethod === 'phone' ? 'input[name="email"]' : 'input[name="first_name"]')
  }

  // اعتبارسنجی مرحله دوم (اطلاعات تکمیلی و رمز عبور)
  const validateStep2 = () => {
    const errors = {}

    if (authMethod === 'phone') {
      const error = emailError(formData.email.trim())
      if (error) errors.email = error
    }
    if (!formData.username.trim()) {
      errors.username = 'وارد کردن نام کاربری الزامی است.'
    } else if (!/^[a-zA-Z0-9_]+$/.test(formData.username.trim())) {
      errors.username = 'نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و زیرخط (_) باشد.'
    } else if (formData.username.trim().length < 3) {
      errors.username = 'نام کاربری باید حداقل ۳ کاراکتر باشد.'
    }

    const passwordError = passwordRuleError(formData.password, true)
    if (passwordError) errors.password = passwordError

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
      focusAfterRender()
      toast.error('لطفاً خطاهای مشخص‌شده در فرم را اصلاح کنید.')
      return
    }

    setIsLoading(true)
    const result = await register({
      username: formData.username.trim(),
      email: (authMethod === 'email' ? formData.identifier : formData.email).trim(),
      phone_number: authMethod === 'phone' ? formData.identifier.trim() : '',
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
      const identifierError = serverErrors[authMethod === 'email' ? 'email' : 'phone_number']
      if (identifierError) {
        serverErrors.identifier = identifierError
        setStep(1)
      }
      setFieldErrors(serverErrors)
      focusAfterRender()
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
    <AuthLayout step={step} title={step === 1 ? 'ثبت‌نام و ساخت حساب کاربری' : 'تکمیل مشخصات حساب'}>
      {/* ======================= مرحله اول: ایمیل یا شماره موبایل ======================= */}
      {step === 1 && (
        <form ref={formRef} onSubmit={handleNextStep} className="space-y-5" noValidate>
          {/* Field styled exactly like Login */}
          <div>
            <label htmlFor="register-identifier" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
              {authMethod === 'email' ? 'آدرس ایمیل' : 'شماره موبایل'}{' '}
              <span className="text-indigo-700 dark:text-cyan-300">*</span>
            </label>
            <div className="relative">
              <input
                type={authMethod === 'email' ? 'email' : 'tel'}
                id="register-identifier"
                name="identifier"
                autoComplete={authMethod === 'email' ? 'email' : 'tel'}
                aria-invalid={Boolean(fieldErrors.identifier)}
                aria-describedby={fieldErrors.identifier ? 'register-identifier-error' : authMethod === 'phone' ? 'register-phone-hint' : undefined}
                value={authMethod === 'phone' ? toPersianDigits(formData.identifier) : formData.identifier}
                onChange={handleChange}
                required
                dir="ltr"
                placeholder={
                  authMethod === 'email' ? 'name@example.com' : '۰۹*********'
                }
                className={`${getInputClass('identifier', 'pr-11 pl-4 text-left')} font-mono`}
              />
              {authMethod === 'email' ? (
                <Mail className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
              ) : (
                <Phone className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
              )}
            </div>
            {authMethod === 'phone' && <p id="register-phone-hint" className="mt-2 text-xs leading-6 text-slate-700 dark:text-slate-300">
              در مرحلهٔ بعد، ایمیل حساب را هم وارد کنید.
            </p>}
            {fieldErrors.identifier && (
              <p id="register-identifier-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{fieldErrors.identifier}</span>
              </p>
            )}
          </div>

          {/* دکمه ادامه */}
          <button
            type="submit"
            className="w-full py-3.5 mt-2 rounded-xl glass-btn-primary flex items-center justify-center gap-2 cursor-pointer text-sm font-bold"
          >
            <span>ادامه</span>
          </button>

          {/* تقسیم‌کننده یا */}
          <div className="text-center text-xs text-slate-500 dark:text-slate-400 font-medium my-2">
            یا
          </div>

          {/* انتخاب روش ثبت‌نام و ورود سازمانی */}
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setAuthMethod(authMethod === 'email' ? 'phone' : 'email')
                setFormData((prev) => ({ ...prev, identifier: '', email: '' }))
                setFieldErrors({})
                focusAfterRender('input[name="identifier"]')
              }}
              className="text-indigo-700 dark:text-cyan-300 min-h-11 font-bold cursor-pointer"
            >
              {authMethod === 'email' ? 'ثبت‌نام با موبایل' : 'ثبت‌نام با ایمیل'}
            </button>

            <span aria-hidden="true" className="h-4 border-s border-slate-300 dark:border-slate-600" />

            <button
              type="button"
              disabled title="فعلاً در دسترس نیست"
              className="inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 text-slate-500 dark:text-slate-400"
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
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4" noValidate>
          {/* Badge نمایش شناسه مرحله اول با امکان ویرایش */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-blue-50/80 dark:bg-white/5 border border-blue-200/80 dark:border-white/10 text-xs">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Check className="w-4 h-4 text-indigo-700 dark:text-cyan-300" />
              <span className="text-slate-600 dark:text-slate-300">
                {authMethod === 'email' ? 'آدرس ایمیل:' : 'شماره موبایل:'}
              </span>
              <span className="min-w-0 break-all font-bold text-slate-900 dark:text-white font-mono" dir="ltr">
                {authMethod === 'phone' ? toPersianDigits(formData.identifier) : formData.identifier}
              </span>
            </div>
            <ActionIcon action="edit" label={authMethod === 'email' ? 'ویرایش ایمیل' : 'ویرایش شماره موبایل'}
              onClick={() => { setStep(1); focusAfterRender('input[name="identifier"]') }} />
          </div>

          {authMethod === 'phone' && <div>
            <label htmlFor="register-email" className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">
              آدرس ایمیل <span className="text-indigo-700 dark:text-cyan-300">*</span>
            </label>
            <div className="relative">
              <input id="register-email" name="email" type="email" dir="ltr" autoComplete="email" required
                value={formData.email} onChange={handleChange} placeholder="name@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
                className={getInputClass('email', 'pr-11 pl-4 text-left font-mono')} />
              <Mail aria-hidden="true" className="absolute right-4 top-3.5 size-4 text-slate-500 dark:text-slate-300" />
            </div>
            {fieldErrors.email && <p id="register-email-error" role="alert" className="mt-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {fieldErrors.email}
            </p>}
          </div>}

          {/* First Name & Last Name (Side by Side) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="register-first_name" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                نام
              </label>
              <div className="relative">
                <input
                  type="text"
                  id="register-first_name"
                  name="first_name"
                  autoComplete="given-name"
                  aria-invalid={Boolean(fieldErrors.first_name)}
                  aria-describedby={fieldErrors.first_name ? 'register-first_name-error' : undefined}
                  value={formData.first_name}
                  onChange={handleChange}
                  className={getInputClass('first_name', 'pr-10')}
                />
                <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
              </div>
              {fieldErrors.first_name && (
                <p id="register-first_name-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.first_name}</span>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="register-last_name" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                نام خانوادگی
              </label>
              <div className="relative">
                <input
                  type="text"
                  id="register-last_name"
                  name="last_name"
                  autoComplete="family-name"
                  aria-invalid={Boolean(fieldErrors.last_name)}
                  aria-describedby={fieldErrors.last_name ? 'register-last_name-error' : undefined}
                  value={formData.last_name}
                  onChange={handleChange}
                  className={getInputClass('last_name', 'pr-10')}
                />
                <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
              </div>
              {fieldErrors.last_name && (
                <p id="register-last_name-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.last_name}</span>
                </p>
              )}
            </div>
          </div>

          {/* Username */}
          <div>
            <label htmlFor="register-username" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
              نام کاربری (فقط انگلیسی) <span className="text-indigo-700 dark:text-cyan-300">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                id="register-username"
                name="username"
                autoComplete="username"
                aria-invalid={Boolean(fieldErrors.username)}
                aria-describedby={fieldErrors.username ? 'register-username-error' : undefined}
                value={formData.username}
                onChange={handleChange}
                required
                dir="ltr"
                className={`${getInputClass('username', 'pr-11 pl-4 text-left')} font-mono`}
              />
              <User className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
            </div>
            {fieldErrors.username && (
              <p id="register-username-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{fieldErrors.username}</span>
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <label htmlFor="register-password" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
              رمز عبور (حداقل ۸ کاراکتر) <span className="text-indigo-700 dark:text-cyan-300">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                id="register-password"
                name="password"
                autoComplete="new-password"
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'register-password-error' : 'register-password-help'}
                value={formData.password}
                onChange={handleChange}
                required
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

            <p id="register-password-help" className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
              ۸ تا ۱۲۸ نویسه، حداقل یک حرف و یک رقم، بدون فاصله در ابتدا و انتها
            </p>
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
              <p id="register-password-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{fieldErrors.password}</span>
              </p>
            )}
          </div>

          {/* Confirm Password */}
          <div>
            <label htmlFor="register-confirmPassword" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
              تکرار رمز عبور <span className="text-indigo-700 dark:text-cyan-300">*</span>
            </label>
            <div className="relative">
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                id="register-confirmPassword"
                name="confirmPassword"
                autoComplete="new-password"
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={fieldErrors.confirmPassword ? 'register-confirmPassword-error' : undefined}
                value={formData.confirmPassword}
                onChange={handleChange}
                required
                dir="ltr"
                className={`${getInputClass('confirmPassword', 'pr-11 pl-11 text-left')} font-mono`}
              />
              <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
              <button
                type="button"
                aria-label={showConfirmPassword ? 'پنهان کردن تکرار رمز عبور' : 'نمایش تکرار رمز عبور'}
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute left-1 top-1/2 -translate-y-1/2 grid size-11 place-items-center text-slate-600 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer"
              >
                {showConfirmPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <p id="register-confirmPassword-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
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
              <><LoadingDots inline /><span className="sr-only">در حال پردازش…</span></>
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
        <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
          قبلاً عضو شده‌اید؟{' '}
          <Link
            to="/login"
            className="text-indigo-700 dark:text-cyan-300 hover:underline font-bold"
          >
            ورود به حساب
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default Register
