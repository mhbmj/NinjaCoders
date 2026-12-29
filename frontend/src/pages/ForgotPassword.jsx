import LoadingDots from '../components/LoadingDots'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'
import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BookOpen,
  Mail,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Edit2,
} from 'lucide-react'
import toast from 'react-hot-toast'

const ForgotPassword = () => {
  // مرحله ۱: دریافت ایمیل یا نام کاربری
  // مرحله ۲: ورود کد تایید و تنظیم رمز جدید
  const [step, setStep] = useState(1)

  const [identifier, setIdentifier] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [fieldErrors, setFieldErrors] = useState({})
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const navigate = useNavigate()

  // سنجش میزان سختی رمز عبور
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

  const passwordStrength = getPasswordStrength(newPassword)

  // ارسال کد تایید در مرحله ۱
  const handleSendCode = (e) => {
    e.preventDefault()
    const value = identifier.trim()

    if (!value) {
      e.currentTarget.elements.identifier.focus()
      setFieldErrors({ identifier: 'وارد کردن آدرس ایمیل یا نام کاربری الزامی است.' })
      return
    }

    setIsLoading(true)
    setTimeout(() => {
      setIsLoading(false)
      setFieldErrors({})
      setStep(2)
      toast.success('کد تایید با موفقیت ارسال شد.')
    }, 700)
  }

  // اعتبارسنجی و ثبت رمز عبور جدید در مرحله ۲
  const handleResetPassword = (e) => {
    e.preventDefault()
    const errors = {}

    if (!otpCode.trim()) {
      errors.otpCode = 'وارد کردن کد تایید الزامی است.'
    } else if (otpCode.trim().length < 4) {
      errors.otpCode = 'کد تایید نامعتبر است.'
    }

    if (!newPassword) {
      errors.newPassword = 'وارد کردن رمز عبور جدید الزامی است.'
    } else if (newPassword.length < 8) {
      errors.newPassword = 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'تکرار رمز عبور جدید الزامی است.'
    } else if (newPassword !== confirmPassword) {
      errors.confirmPassword = 'تکرار رمز عبور با رمز عبور جدید مطابقت ندارد.'
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      e.currentTarget.elements.namedItem(Object.keys(errors)[0])?.focus()
      return
    }

    setIsLoading(true)
    setTimeout(() => {
      setIsLoading(false)
      toast.success('رمز عبور شما با موفقیت تغییر یافت. اکنون وارد شوید.')
      navigate('/login')
    }, 800)
  }

  const getInputClass = (fieldName, extraPadding = 'pr-11') => `
    w-full px-4 py-3 ${extraPadding} text-sm rounded-xl transition-all shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 dark:focus-visible:outline-cyan-300 font-medium
    ${
      fieldErrors[fieldName]
        ? 'bg-rose-50 dark:bg-rose-500/10 border-2 border-rose-500 text-slate-900 dark:text-white focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
        : 'bg-white dark:bg-slate-900/70 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-600 dark:placeholder:text-slate-400 focus:border-blue-600 dark:focus:border-cyan-400 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-cyan-400/40'
    }
  `

  return (
    <div className="min-h-[calc(100vh-6rem)] flex items-center justify-center p-4 py-8">
      <div className="w-full max-w-md glass-card p-8 sm:p-10 !rounded-3xl relative overflow-hidden">
        {/* Glow ambient background inside card */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 dark:bg-indigo-500/15 rounded-full blur-[70px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-cyan-500/10 rounded-full blur-[70px] pointer-events-none" />

        <div className="relative z-10">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex w-13 h-13 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1.5px] shadow-lg shadow-blue-500/20 mb-4">
              <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[14px] flex items-center justify-center text-blue-600 dark:text-cyan-300 backdrop-blur-md">
                <BookOpen className="w-6 h-6" />
              </div>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              بازیابی رمز عبور
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1.5 font-medium">
              سامانه مدیریت و بایگانی منابع دیجیتال کتابخانه
            </p>
          </div>

          {/* ======================= مرحله ۱: ورود ایمیل یا نام کاربری ======================= */}
          {step === 1 && (
            <form onSubmit={handleSendCode} className="space-y-5" noValidate>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-semibold">
                آدرس ایمیل یا نام کاربری خود را وارد نمایید تا رمز یکبار مصرف برای شما ارسال شود.
              </p>

              <div>
                <label htmlFor="reset-identifier" className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                  نام کاربری یا ایمیل <span className="text-blue-600 dark:text-cyan-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="identifier" id="reset-identifier" required
                    autoComplete="username"
                    aria-invalid={Boolean(fieldErrors.identifier)}
                    aria-describedby={fieldErrors.identifier ? 'reset-identifier-error' : undefined}
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value)
                      if (fieldErrors.identifier) setFieldErrors({})
                    }}
                    dir="ltr"
                    placeholder="name@example.com"
                    className={`${getInputClass('identifier', 'pr-11 pl-4 text-left')} font-mono`}
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                </div>
                {fieldErrors.identifier && (
                  <p role="alert" id="reset-identifier-error" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.identifier}</span>
                  </p>
                )}
              </div>

              {/* دکمه ارسال کد تایید */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 mt-2 rounded-xl glass-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 text-sm font-bold shadow-lg shadow-blue-500/25"
              >
                {isLoading ? (
                  <><LoadingDots inline /><span className="sr-only">در حال پردازش…</span></>
                ) : (
                  <span>ارسال کد تایید</span>
                )}
              </button>
            </form>
          )}

          {/* ======================= مرحله ۲: وارد کردن کد و رمز جدید ======================= */}
          {step === 2 && (
            <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
              {/* Badge نمایش شناسه و بازگشت به مرحله ۱ */}
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-blue-50/80 dark:bg-white/5 border border-blue-200/80 dark:border-white/10 text-xs mb-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                  <span className="text-slate-600 dark:text-slate-300">کد ارسال شد به:</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono" dir="ltr">
                    {identifier}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1)
                    setFieldErrors({})
                  }}
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-cyan-400 hover:underline font-bold cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>تغییر</span>
                </button>
              </div>

              {/* کد تایید */}
              <div>
                <label htmlFor="reset-otpCode" className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                  کد تایید ارسال‌شده <span className="text-blue-600 dark:text-cyan-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="otpCode" id="reset-otpCode" required
                    autoComplete="one-time-code" inputMode="numeric" autoFocus
                    aria-invalid={Boolean(fieldErrors.otpCode)}
                    aria-describedby={fieldErrors.otpCode ? 'reset-otpCode-error' : undefined}
                    value={toPersianDigits(otpCode)}
                    onChange={(e) => {
                      setOtpCode(toAsciiDigits(e.target.value))
                      if (fieldErrors.otpCode) setFieldErrors((prev) => ({ ...prev, otpCode: '' }))
                    }}
                    dir="ltr"
                    maxLength={6}
                    placeholder="کد ۵ یا ۶ رقمی"
                    className={`${getInputClass('otpCode', 'pr-11 pl-4 text-left')} font-mono tracking-widest text-center`}
                  />
                  <KeyRound className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                </div>
                {fieldErrors.otpCode && (
                  <p role="alert" id="reset-otpCode-error" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.otpCode}</span>
                  </p>
                )}
              </div>

              {/* رمز عبور جدید */}
              <div>
                <label htmlFor="reset-newPassword" className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                  رمز عبور جدید (حداقل ۸ کاراکتر) <span className="text-blue-600 dark:text-cyan-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="newPassword" id="reset-newPassword" required
                    autoComplete="new-password"
                    aria-invalid={Boolean(fieldErrors.newPassword)}
                    aria-describedby={fieldErrors.newPassword ? 'reset-newPassword-error' : undefined}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value)
                      if (fieldErrors.newPassword) setFieldErrors((prev) => ({ ...prev, newPassword: '' }))
                    }}
                    dir="ltr"
                    className={`${getInputClass('newPassword', 'pr-11 pl-11 text-left')} font-mono`}
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                  <button
                    type="button"
                    aria-label={showPassword ? 'پنهان کردن رمز عبور جدید' : 'نمایش رمز عبور جدید'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute left-0 inset-y-0 grid w-11 place-items-center text-slate-600 dark:text-slate-300 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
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

                {fieldErrors.newPassword && (
                  <p role="alert" id="reset-newPassword-error" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.newPassword}</span>
                  </p>
                )}
              </div>

              {/* تکرار رمز عبور جدید */}
              <div>
                <label htmlFor="reset-confirmPassword" className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                  تکرار رمز عبور جدید <span className="text-blue-600 dark:text-cyan-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    name="confirmPassword" id="reset-confirmPassword" required
                    autoComplete="new-password"
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    aria-describedby={fieldErrors.confirmPassword ? 'reset-confirmPassword-error' : undefined}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value)
                      if (fieldErrors.confirmPassword) setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }))
                    }}
                    dir="ltr"
                    className={`${getInputClass('confirmPassword', 'pr-11 pl-11 text-left')} font-mono`}
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                  <button
                    type="button"
                    aria-label={showConfirmPassword ? 'پنهان کردن تکرار رمز عبور' : 'نمایش تکرار رمز عبور'}
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute left-0 inset-y-0 grid w-11 place-items-center text-slate-600 dark:text-slate-300 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldErrors.confirmPassword && (
                  <p role="alert" id="reset-confirmPassword-error" className="text-xs text-rose-700 dark:text-rose-300 mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.confirmPassword}</span>
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 mt-4 glass-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 text-sm font-bold shadow-lg shadow-blue-500/25"
              >
                {isLoading ? (
                  <><LoadingDots inline /><span className="sr-only">در حال پردازش…</span></>
                ) : (
                  <span>تنظیم رمز عبور جدید و ورود</span>
                )}
              </button>
            </form>
          )}

          {/* Footer: بازگشت به ورود */}
          <div className="mt-8 pt-5 border-t border-slate-200/80 dark:border-white/10 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-cyan-400 hover:underline font-bold"
            >
              <ArrowRight className="w-4 h-4" />
              <span>بازگشت به صفحه ورود</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ForgotPassword
