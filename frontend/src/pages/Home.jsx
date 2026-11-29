import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Search, PlusCircle, Calendar, User, FileText, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import axiosClient from '../api/axiosClient'

const Home = () => {
  const { isLibrarian, isAuthenticated } = useAuth()
  const [resources, setResources] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    const fetchResources = async () => {
      try {
        const res = await axiosClient.get('/resources/')
        // DRF may return array or paginated object with `results`
        const data = Array.isArray(res.data) ? res.data : res.data?.results || []
        setResources(data)
      } catch (err) {
        console.warn('Could not load resources from backend:', err)
      } finally {
        setIsLoading(false)
      }
    }

    fetchResources()
  }, [])

  const filteredResources = resources.filter((item) =>
    item.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.authors?.some((a) => a.name?.toLowerCase().includes(searchQuery.toLowerCase()))
  )

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Hero Header */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-700 rounded-2xl p-8 sm:p-10 text-white mb-8 shadow-sm">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/20 text-white backdrop-blur-sm mb-3">
            <CheckCircle2 className="w-3.5 h-3.5" />
            نسخه آزمایشی اسپرینت ۱
          </span>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-3">
            بایگانی دیجیتال کتب و اسناد علمی
          </h1>
          <p className="text-blue-100 text-sm sm:text-base leading-relaxed mb-6">
            دسترسی متمرکز، جست‌وجوی ساختاریافته و نگهداری امن منابع با قالب‌های استاندارد PDF و EPUB
          </p>

          {/* Search Input */}
          <div className="relative max-w-lg">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جست‌وجو بر اساس عنوان کتاب یا نام نویسنده..."
              className="w-full bg-white text-slate-800 placeholder:text-slate-400 text-sm rounded-xl py-3 pr-11 pl-4 shadow-sm focus:outline-none focus:ring-2 focus:ring-white/40 transition-all"
            />
            <Search className="w-5 h-5 text-slate-400 absolute right-3.5 top-3.5" />
          </div>
        </div>
      </div>

      {/* Catalog Section Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900">کاتالوگ و فهرست منابع</h2>
          <p className="text-xs text-slate-500 mt-1">
            {isLoading ? 'در حال دریافت اطلاعات...' : `${filteredResources.length} منبع در دسترس`}
          </p>
        </div>

        {isLibrarian && (
          <Link
            to="/create-resource"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm shadow-blue-500/20 transition-all"
          >
            <PlusCircle className="w-4 h-4" />
            <span>ثبت منبع جدید</span>
          </Link>
        )}
      </div>

      {/* Content Grid / Loading / Empty */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse">
              <div className="w-full h-48 bg-slate-200 rounded-lg mb-4" />
              <div className="h-4 bg-slate-200 rounded w-3/4 mb-2" />
              <div className="h-3 bg-slate-200 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredResources.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {filteredResources.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-md transition-shadow flex flex-col"
            >
              <div className="h-48 bg-slate-100 flex items-center justify-center relative overflow-hidden">
                {item.cover_image ? (
                  <img
                    src={item.cover_image}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <BookOpen className="w-16 h-16 text-slate-300" />
                )}
                <span className="absolute top-2 left-2 bg-slate-900/70 text-white text-[10px] uppercase font-bold px-2 py-0.5 rounded backdrop-blur-xs">
                  {item.file_type || 'PDF'}
                </span>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-base mb-1 line-clamp-1" title={item.title}>
                    {item.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-2">
                    <User className="w-3.5 h-3.5" />
                    <span className="line-clamp-1">
                      {item.authors?.map((a) => a.name).join('، ') || 'نویسنده نامشخص'}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {item.publication_year || 'نامشخص'}
                  </span>
                  <span className="text-blue-600 font-medium">مشاهده جزئیات &larr;</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center max-w-lg mx-auto my-12">
          <div className="inline-flex w-16 h-16 rounded-2xl bg-blue-50 items-center justify-center text-blue-600 mb-4">
            <BookOpen className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 mb-1">هنوز منبعی ثبت نشده است</h3>
          <p className="text-sm text-slate-500 mb-6">
            کتابداران و مدیران می‌توانند از طریق فرم ثبت، اولین کتاب یا سند را بارگذاری نمایند.
          </p>
          {isLibrarian && (
            <Link
              to="/create-resource"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm shadow-blue-500/20 transition-all"
            >
              <PlusCircle className="w-4 h-4" />
              <span>ثبت اولین کتاب</span>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

export default Home
