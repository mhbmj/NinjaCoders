import FeedbackPanel from '../components/FeedbackPanel'
import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { readFilters } from '../api/catalog'
import ResourceGrid from '../components/ResourceGrid'
import featuredFront from '../assets/featured-front.png'
import featuredBack from '../assets/featured-back.png'

function CatalogPreview() {
  const [resources, setResources] = useState(null)
  const [failed, setFailed] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get('/resources/', { params: { page_size: 4 }, inlineFeedback: true, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResources((data.results ?? data).slice(0, 4))
      })
      .catch(error => {
        if (!controller.signal.aborted) setFailed(error.response?.status || true)
      })
    return () => controller.abort()
  }, [attempt])

  return (
    <section aria-labelledby="shelf-heading">
      <div className="mb-5 flex items-center justify-between gap-3 border-t border-stone-300 pt-5 dark:border-slate-700">
        <h2 id="shelf-heading" className="text-lg font-black text-slate-900 dark:text-white sm:text-2xl">منابع کتابخانه</h2>
        <Link to="/resources" className="inline-flex min-h-11 items-center gap-2 text-xs font-bold text-indigo-800 hover:underline dark:text-cyan-300 sm:text-sm">
          مشاهدهٔ همهٔ منابع <ArrowLeft size={17} aria-hidden="true" />
        </Link>
      </div>
      {failed ? <FeedbackPanel kind={failed === 403 ? 'forbidden' : 'error'}
        message={failed === 403 ? 'اجازه مشاهده این فهرست را ندارید.' : 'دریافت منابع ممکن نشد.'}
        onRetry={() => { setFailed(null); setAttempt(n => n + 1) }} /> :
        resources === null ? <LoadingDots label="در حال دریافت منابع…" className="min-h-64" /> :
          resources.length ? <ResourceGrid resources={resources} /> : <FeedbackPanel message="هنوز منبعی ثبت نشده است." />}
    </section>
  )
}

export default function Home() {
  const [params] = useSearchParams()
  // Keep old catalog bookmarks working.
  if (params.has('search') || params.has('page') || Object.keys(readFilters(params)).length) {
    return <Navigate to={{ pathname: '/resources', search: params.toString() }} replace />
  }

  return (
    <div className="mx-auto max-w-7xl px-4 text-slate-700 dark:text-slate-200 sm:px-6 lg:px-8">
      <section className="grid items-center gap-4 pb-9 pt-3 md:grid-cols-2 md:gap-8 md:py-12 lg:px-8">
        <div className="order-2 text-center md:order-1 md:text-right">
          <h1 className="text-2xl font-black leading-[1.55] text-[#172a45] dark:text-slate-50 md:text-[2.5rem]">
            سامانه مدیریت منابع دیجیتال
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-slate-600 dark:text-slate-300 md:mx-0 md:text-base md:leading-8">
            بایگانی، جست‌وجو و دسترسی یکپارچه به منابع الکترونیکی کتابخانه.
          </p>
          <Link to="/resources" className="glass-btn-primary mt-6 inline-flex min-h-12 items-center gap-6 px-6 text-sm">
            کاوش در منابع <ArrowLeft size={18} aria-hidden="true" />
          </Link>
        </div>
        <div aria-hidden="true" className="relative order-1 mx-auto aspect-[6/5] w-[80%] max-w-[30rem] md:order-2 md:w-full">
          <svg viewBox="0 0 480 400" fill="none" className="absolute inset-0 w-full text-[#b88044] dark:text-[#d4a774]">
            <path d="M66 363V209a174 174 0 0 1 348 0v154" className="fill-[#f0e9da] dark:fill-[#1e2c40]" />
            <g stroke="currentColor" opacity=".65">
              <path d="M53 363V209a187 187 0 0 1 374 0v154M46 363V209a194 194 0 0 1 388 0v154M7 363h466m-444 6h422" />
              <path d="m240 3 12 16-12 16-12-16Z" className="fill-[#faf9f5] dark:fill-[#101722]" />
            </g>
            <path d="m240 11 5 8-5 8-5-8Z" fill="currentColor" />
          </svg>
          <div className="absolute inset-x-[12%] bottom-[8%] h-[5%] rounded-[50%] bg-black/25 blur-md" />
          <img src={featuredBack} alt="" fetchPriority="high" className="absolute bottom-[-1%] right-[-7%] w-[83%] drop-shadow-lg" />
          <img src={featuredFront} alt="" fetchPriority="high" className="absolute bottom-[-5%] left-[-4%] w-[86%] drop-shadow-xl" />
        </div>
      </section>

      <CatalogPreview />
    </div>
  )
}
