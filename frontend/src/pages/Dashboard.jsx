import React from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Dashboard() {
  const { isAdmin } = useAuth()
  return (
    <section dir="rtl" className="glass-card mx-auto w-full max-w-4xl p-6 sm:p-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{isAdmin ? 'پنل مدیر' : 'پنل کتابدار'}</h1>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link to="/dashboard/resources" className="glass-btn-primary px-5 py-3">مدیریت منابع</Link>
        <Link to="/create-resource" className="rounded-xl px-4 py-3 text-blue-700 hover:underline dark:text-cyan-300">افزودن منبع</Link>
        <Link to="/resources" className="rounded-xl px-4 py-3 text-blue-700 hover:underline dark:text-cyan-300">مشاهدهٔ کاتالوگ</Link>
      </div>
    </section>
  )
}
