import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, Calendar, User } from 'lucide-react'
import { toPersianDigits } from '../utils/digits'

export default function ResourceGrid({ resources, catalogQuery = '' }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
      {resources.map((item) => (
        <Link to={`/resources/${item.id}`} state={{ catalogQuery }}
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
  )
}
