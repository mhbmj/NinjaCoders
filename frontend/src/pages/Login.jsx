import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, Eye, EyeOff, LogIn, Lock, User, Sparkles } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const Login = () => {
  const [formData, setFormData] = useState({
    username: '',
    password: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const { login } = useAuth()
  const navigate = useNavigate()

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.username.trim() || !formData.password) {
      return
    }

    setIsLoading(true)
    const result = await login(formData.username.trim(), formData.password)
    setIsLoading(false)

    if (result.success) {
      navigate('/')
    }
  }

  return (
    <div className="min-h-[calc(100vh-6rem)] flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-card-dark p-8 sm:p-10 !rounded-3xl relative overflow-hidden">
        {/* Glow ambient background inside card */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/15 rounded-full blur-[70px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-cyan-500/10 rounded-full blur-[70px] pointer-events-none" />

        <div className="relative z-10">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex w-13 h-13 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-400 p-[1px] shadow-lg shadow-blue-500/30 mb-4">
              <div className="w-full h-full bg-slate-950/80 rounded-[15px] flex items-center justify-center text-cyan-300 backdrop-blur-md">
                <BookOpen className="w-6 h-6" />
              </div>
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">ورود به حساب کاربری</h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
              جهت دسترسی به کاتالوگ و منابع کتابخانه وارد شوید
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Username / Email */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                نام کاربری یا ایمیل <span className="text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  name="username"
                  value={formData.username}
                  onChange={handleChange}
                  required
                  placeholder="مثال: mahtab یا user@example.com"
                  className="w-full px-4 py-3 pr-11 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                />
                <User className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                رمز عبور <span className="text-cyan-400">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                  placeholder="رمز عبور حساب خود را وارد کنید"
                  className="w-full px-4 py-3 pr-11 pl-11 text-sm rounded-xl bg-white/5 border border-white/15 text-white placeholder:text-slate-500 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400/60 transition-all shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.1)]"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute right-4 top-3.5" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute left-4 top-3.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 mt-2 rounded-xl glass-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed text-sm"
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
          <div className="mt-8 pt-6 border-t border-white/10 text-center">
            <p className="text-xs text-slate-400">
              هنوز حساب کاربری ندارید؟{' '}
              <Link to="/register" className="text-cyan-400 hover:text-cyan-300 font-semibold hover:underline">
                عضویت در کتابخانه
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
