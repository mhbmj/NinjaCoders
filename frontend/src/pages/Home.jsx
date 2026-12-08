import { toPersianDigits } from '../utils/digits'
import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BookOpen, Search, PlusCircle, Calendar, User, ArrowLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import axiosClient from '../api/axiosClient'
import featuredFront from '../assets/featured-front.png'
import featuredBack from '../assets/featured-back.png'

const Home = () => {
  const { isLibrarian } = useAuth()
  const [resources, setResources] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [params, setParams] = useSearchParams()
  const search = params.get('search') || ''
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  const [searchQuery, setSearchQuery] = useState(search)
  const [total, setTotal] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => setSearchQuery(search), [search])
  useEffect(() => {
    const controller = new AbortController()
    setIsLoading(true)
    setError(false)
    axiosClient.get('/resources/', {
      params: { page, search }, signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return
      const rows = Array.isArray(data) ? data : data.results
      setResources(rows)
      setTotal(data.count ?? rows.length)
      setHasNext(Boolean(data.next))
    }).catch(() => {
      if (!controller.signal.aborted) setError(true)
    }).finally(() => {
      if (!controller.signal.aborted) setIsLoading(false)
    })
    return () => controller.abort()
  }, [page, search, attempt])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
      {/* Hero Liquid Glass Card */}
      <div className="glass-card p-8 sm:p-12 mb-10 overflow-hidden">
        {/* Glow accents */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-blue-500/10 dark:bg-blue-500/20 rounded-full blur-[80px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-indigo-500/10 dark:bg-indigo-500/15 rounded-full blur-[80px] pointer-events-none" />

        <div dir="rtl" className="relative z-10 grid items-center gap-8 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14">
          <div className="order-2 min-w-0 md:order-1">
          <h1 className="text-[2.5rem] font-black tracking-tight text-slate-900 dark:text-white mb-4 leading-tight">
            بایگانی هوشمند و دسترسی به منابع دیجیتال
          </h1>

          <p className="text-slate-600 dark:text-slate-300 text-sm sm:text-base leading-relaxed mb-8 font-medium">
            سامانه یکپارچه جست‌وجو، نگهداری و مطالعه امن اسناد و کتب الکترونیکی با پشتیبانی از فرمت‌های استاندارد PDF و EPUB
          </p>

          {/* Liquid Glass Search Box */}
          <form className="relative max-w-xl group" onSubmit={(event) => {
            event.preventDefault()
            setParams(searchQuery.trim() ? { search: searchQuery.trim() } : {})
          }}>
            <label htmlFor="catalog-search" className="mb-2 block text-sm font-semibold">جست‌وجو در منابع</label>
            <div className="relative">
            <input id="catalog-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جست‌وجو در عنوان کتاب، پدیدآورنده یا موضوع..."
              className="w-full bg-white/90 dark:bg-slate-900/70 border border-slate-300/80 dark:border-white/20 text-slate-900 dark:text-white placeholder:text-slate-600 dark:placeholder:text-slate-500 text-sm rounded-2xl py-3.5 pr-12 pl-4 backdrop-blur-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-cyan-400/40 focus:border-blue-600 dark:focus:border-cyan-400 transition-all"
            />
            <button type="submit" aria-label="جست‌وجو" className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-blue-700 dark:text-cyan-300 focus-visible:outline-blue-600">
              <Search size={20} />
            </button>
            </div>
          </form>
          </div>

          <div aria-hidden="true" className="relative order-1 mx-auto aspect-[10/9] w-full max-w-[34rem] md:order-2 [perspective:900px]">
            <div className="absolute inset-x-[10%] bottom-[5%] h-[12%] rounded-[50%] bg-slate-950/25 blur-xl dark:bg-black/60" />
            <img
              src={featuredBack}
              alt=""
              className="absolute bottom-[-4%] right-[-17%] w-[97%] max-w-none drop-shadow-xl [transform:rotateY(-12deg)_rotateZ(7deg)]"
            />
            <div className="absolute bottom-[-4%] left-[-12%] w-[100%] drop-shadow-2xl [transform:rotateY(-15deg)_rotateZ(-5deg)]">
              <img src={featuredFront} alt="" className="block w-full" />
            </div>
          </div>
        </div>
      </div>

      {/* Catalog Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span>کاتالوگ و منابع موجود</span>
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 font-medium">
              {error ? 'خطا' : isLoading ? 'در حال بارگذاری...' : `${toPersianDigits(total)} عنوان`}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            منابع منتشرشده و قابل مطالعه بر اساس سطح دسترسی شما
          </p>
        </div>

        {isLibrarian && (
          <Link
            to="/create-resource"
            className="glass-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm"
          >
            <PlusCircle className="w-4 h-4" />
            <span>ثبت کتاب جدید</span>
          </Link>
        )}
      </div>

      {/* Resource Grid / Loading / Empty State */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="glass-card p-4 rounded-2xl animate-pulse"
            >
              <div className="w-full h-52 bg-slate-200/70 dark:bg-white/10 rounded-xl mb-4" />
              <div className="h-4 bg-slate-200/80 dark:bg-white/15 rounded w-3/4 mb-2" />
              <div className="h-3 bg-slate-200/60 dark:bg-white/10 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div role="alert">دریافت منابع ممکن نشد. <button onClick={() => setAttempt(attempt + 1)}>تلاش دوباره</button></div>
      ) : resources.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {resources.map((item) => (
            <Link to={`/resources/${item.id}`} state={{ catalogQuery: params.toString() }}
              key={item.id}
              className="glass-card group overflow-hidden !rounded-2xl hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between"
            >
              {/* Cover area */}
              <div className="relative flex h-60 items-center justify-center overflow-hidden border-b border-slate-100 bg-slate-100 px-5 py-4 dark:border-white/5 dark:bg-slate-900/80 sm:h-52 sm:p-3">
                {item.cover_image ? (
                  <img
                    src={item.cover_image}
                    alt={item.title}
                    className="h-full w-full object-contain transition-transform duration-500 motion-safe:group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="text-slate-400 dark:text-slate-500 flex flex-col items-center gap-2">
                    <BookOpen className="w-12 h-12 text-slate-300 dark:text-slate-600" />
                    <span className="text-xs">بدون تصویر جلد</span>
                  </div>
                )}
                {/* Format pill */}
                <span className="absolute top-3 left-3 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md text-blue-700 dark:text-cyan-300 border border-slate-200 dark:border-white/15 text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full shadow-sm">
                  {item.file_type || 'نامشخص'}
                </span>
              </div>

              {/* Meta details */}
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3
                    className="font-bold text-slate-900 dark:text-white text-base mb-1.5 line-clamp-1 group-hover:text-blue-600 dark:group-hover:text-cyan-300 transition-colors"
                    title={item.title}
                  >
                    {item.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-3">
                    <User className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                    <span className="line-clamp-1">
                      {item.authors?.map((a) => a?.name).filter(Boolean).join('، ') || 'نویسنده نامشخص'}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 text-[11px]">
                    <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                    {toPersianDigits(item.publication_year || 'نامشخص')}
                  </span>
                  <span className="text-blue-600 dark:text-cyan-400 font-medium inline-flex items-center gap-1 group-hover:translate-x-[-2px] transition-transform">
                    <span>مشاهده</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : search ? (
        <p role="status">منبعی برای این جست‌وجو پیدا نشد.</p>
      ) : (
        /* Empty state */
        <div className="glass-card p-12 text-center max-w-lg mx-auto my-12">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-200/80 dark:bg-cyan-500/10 dark:border-cyan-400/30 flex items-center justify-center text-blue-600 dark:text-cyan-300 mx-auto mb-4 shadow-sm backdrop-blur-xl">
            <BookOpen className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">هنوز منبعی ثبت نشده است</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
            کتابداران و مدیران می‌توانند از طریق دکمه زیر، اولین کتاب یا سند دیجیتال را همراه با فایل PDF/EPUB بارگذاری نمایند.
          </p>
          {isLibrarian && (
            <Link
              to="/create-resource"
              className="glass-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <PlusCircle className="w-4 h-4" />
              <span>بارگذاری اولین کتاب</span>
            </Link>
          )}
        </div>
      )}
      {!isLoading && !error && (page > 1 || hasNext) && (
        <nav aria-label="صفحه‌بندی کاتالوگ" className="flex justify-center gap-6 my-6">
          <button disabled={page === 1} onClick={() => setParams({ page: String(page - 1), search })}>قبلی</button>
          <span>صفحه {page.toLocaleString('fa-IR')}</span>
          <button disabled={!hasNext} onClick={() => setParams({ page: String(page + 1), search })}>بعدی</button>
        </nav>
      )}
    </div>
  )
}

export default Home
