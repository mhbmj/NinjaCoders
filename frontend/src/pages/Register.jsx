import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, Eye, EyeOff, Lock, Mail, User, UserPlus } from 'lucide-react'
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
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const { register } = useAuth()
  const navigate = useNavigate()

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (formData.password.length < 8) {
      toast.error('رمز عبور باید حداقل ۸ کاراکتر باشد.')
      return
    }

    if (formData.password !== formData.confirmPassword) {
      toast.error('تکرار رمز عبور با رمز عبور مطابقت ندارد.')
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
    }
  }

  return (
    <div className="min-h-[calc(100vh-6rem)] flex items-center justify-center p-4 py-8">
      <div className="w-full max-w-md glass-card-dark p-8 sm:p-10 !rounded-3xl relative overflow-hidden">
        {/* Glow ambient background inside card */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500/15 rounded-full blur-[70px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-purple-500/10 rounded-full blur-[70px] pointer-events-none" />

        <div className="relative z-10">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex w-13 h-13 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1px] shadow-lg shadow-blue-500/30 mb-4">
              <div className="w-full h-full bg-slate-950/80 rounded-[15px] flex items-center justify-center text-cyan-300 backdrop-blur-md">
                <BookOpen className="w-6 h-6" />
              </div>
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">ثبت‌نام کاربر جدید</h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
              برای مطالعه و دسترسی به کتب، حساب کاربری بسازید
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* First Name & Last Name (Side by Side) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  نام
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="first_name"
                    value={formData.first_name}
                    onChange={handleChange}
                    placeholder="مثال: مهتاب"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                  />
                  <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  نام خانوادگی
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="last_name"
                    value={formData.last_name}
                    onChange={handleChange}
                    placeholder="مثال: مروج"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                  />
                  <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
                </div>
              </div>
            </div>

            {/* Username */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                نام کاربری <span className="text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  name="username"
                  value={formData.username}
                  onChange={handleChange}
                  required
                  placeholder="مثال: mahtab_m"
                  className="w-full px-4 py-2.5 pr-11 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                />
                <User className="w-4 h-4 text-slate-400 absolute right-4 top-3" />
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                آدرس ایمیل <span className="text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  placeholder="name@example.com"
                  className="w-full px-4 py-2.5 pr-11 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                />
                <Mail className="w-4 h-4 text-slate-400 absolute right-4 top-3" />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                رمز عبور (حداقل ۸ کاراکتر) <span className="text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                  placeholder="رمز عبور قوی وارد کنید"
                  className="w-full px-4 py-2.5 pr-11 pl-11 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute left-4 top-3 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                تکرار رمز عبور <span className="text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                  placeholder="تکرار رمز عبور"
                  className="w-full px-4 py-2.5 pr-11 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3" />
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 mt-3 rounded-xl glass-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed text-sm"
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
          <div className="mt-6 pt-5 border-t border-white/10 text-center">
            <p className="text-xs text-slate-400">
              قبلاً عضو شده‌اید؟{' '}
              <Link to="/login" className="text-cyan-400 hover:text-cyan-300 font-semibold hover:underline">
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
