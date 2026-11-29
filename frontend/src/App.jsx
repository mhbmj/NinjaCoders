import React, { useState } from 'react'
import { BookOpen, CheckCircle, ShieldCheck, Users, Layers, Sparkles } from 'lucide-react'

function App() {
  const [testCount, setTestCount] = useState(0)

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/20 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        {/* Header Section */}
        <header className="bg-white/80 backdrop-blur-md rounded-2xl p-8 shadow-sm border border-slate-200/80 mb-8 text-center sm:text-right">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
                <BookOpen className="w-8 h-8" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                  سامانه مدیریت منابع دیجیتال کتابخانه
                </h1>
                <p className="text-sm sm:text-base text-slate-500 mt-1">
                  پروژه مهندسی نرم‌افزار — تیم NinjaCoders (مهتاب، شیبا، ماریه)
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              اسپرینت ۱: فعال
            </span>
          </div>
        </header>

        {/* Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-8">
          <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-sm flex items-start gap-4">
            <div className="p-3 rounded-lg bg-blue-50 text-blue-600">
              <CheckCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">فرانت‌اند آماده</h3>
              <p className="text-xs text-slate-500 mt-1">React + Vite + Tailwind CSS با استایل راست‌چین (RTL) و فونت وزیرمتن</p>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-sm flex items-start gap-4">
            <div className="p-3 rounded-lg bg-indigo-50 text-indigo-600">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">پکیج‌های ارتباطی</h3>
              <p className="text-xs text-slate-500 mt-1">Axios, React Router, Hot-Toast و آیکون‌های Lucide نصب و آماده اتصال</p>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-sm flex items-start gap-4">
            <div className="p-3 rounded-lg bg-purple-50 text-purple-600">
              <Layers className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">پایگاه داده و ERD</h3>
              <p className="text-xs text-slate-500 mt-1">۱۶ موجودیت طراحی شده و دیاگرام نهایی در گیت‌هاب ثبت گردید</p>
            </div>
          </div>
        </div>

        {/* Action / Test Box */}
        <div className="bg-white rounded-2xl p-8 border border-slate-200/80 shadow-sm text-center">
          <div className="inline-flex p-3 rounded-full bg-blue-50 text-blue-600 mb-4">
            <Sparkles className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">تست پویایی کامپوننت و استایل</h2>
          <p className="text-slate-600 max-w-md mx-auto text-sm mb-6">
            زیرساخت فرانت‌اند شما کاملاً آماده توسعه صفحات احراز هویت (Login / Register) و کاتالوگ منابع است.
          </p>

          <button
            onClick={() => setTestCount(prev => prev + 1)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-medium shadow-md shadow-blue-500/20 transition-all duration-150 cursor-pointer"
          >
            تست کلیک و شمارنده: {testCount}
          </button>
        </div>
      </div>
    </div>
  )
}

export default App
