import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { readFilters } from '../api/catalog'
import CatalogSearch from '../components/CatalogSearch'
import ResourceGrid from '../components/ResourceGrid'
import featuredFront from '../assets/featured-front.png'
import featuredBack from '../assets/featured-back.png'

function CatalogPreview() {
  const [resources, setResources] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get('/resources/', { params: { page_size: 4 }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResources((data.results ?? data).slice(0, 4))
      })
      .catch(() => {
        // A failed preview should not block navigation to the full catalog.
        if (!controller.signal.aborted) setResources([])
      })
    return () => controller.abort()
  }, [])

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">منابع کتابخانه</h2>
        <Link to="/resources" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-blue-700 dark:text-cyan-300">
          مشاهدهٔ همهٔ منابع <ArrowLeft size={17} aria-hidden="true" />
        </Link>
      </div>
      {resources === null ? <LoadingDots label="در حال دریافت منابع…" className="min-h-64" /> : <ResourceGrid resources={resources} />}
    </section>
  )
}

export default function Home() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // Keep old catalog bookmarks working.
  if (params.has('search') || params.has('page') || Object.keys(readFilters(params)).length) {
    return <Navigate to={{ pathname: '/resources', search: params.toString() }} replace />
  }

  function searchCatalog(term) {
    navigate({ pathname: '/resources', search: term ? new URLSearchParams({ search: term }).toString() : '' })
  }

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

            <CatalogSearch onSearch={searchCatalog} />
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

      <CatalogPreview />
    </div>
  )
}
