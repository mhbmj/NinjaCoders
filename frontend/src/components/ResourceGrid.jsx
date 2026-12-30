import React from 'react'
import ResourceCover from './ResourceCover'
import FavoriteButton from './FavoriteButton'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, Calendar, User } from 'lucide-react'
import { toPersianDigits } from '../utils/digits'

export default function ResourceGrid({ resources, catalogQuery = '', sidebar = false, catalogKey, onOpen, onRemove, favoritesQuery }) {
  return (
    <div className={`grid grid-cols-1 gap-3 sm:gap-6 sm:grid-cols-2 md:grid-cols-3 ${sidebar ? "" : "lg:grid-cols-4"}`}>
      {resources.map((item) => (
        <div key={item.id} className="glass-card resource-card relative min-w-0 !rounded-2xl">
          <Link to={`/resources/${item.id}`} state={{ catalogQuery, catalogKey, favoritesQuery }} onClick={onOpen}
            className="group flex h-full flex-row justify-between overflow-hidden rounded-2xl focus-visible:outline-indigo-600 dark:focus-visible:outline-cyan-300 sm:flex-col"
          >
            {/* Cover area */}
            <div className="relative flex w-[30%] shrink-0 items-center justify-center overflow-hidden border-slate-100 bg-white p-2 sm:h-52 sm:w-full sm:border-b sm:p-3 dark:border-white/10 dark:bg-slate-800">
              <ResourceCover
                src={item.cover_image}
                alt={item.title}
                className="h-28 w-full object-contain sm:h-full"
                fallback={
                  <div className="flex flex-col items-center gap-2 text-center text-slate-600 dark:text-slate-300">
                    <BookOpen className="size-9 text-slate-400 sm:size-12" aria-hidden="true" />
                    <span className="text-[11px] leading-5 sm:text-xs">بدون تصویر جلد</span>
                  </div>
                }
              />
              {/* Format pill */}
              <span className="absolute left-1 top-1 hidden sm:block sm:top-3 sm:left-3 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md text-blue-700 dark:text-cyan-300 border border-slate-200 dark:border-white/15 text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full shadow-sm">
                {item.file_type || 'نامشخص'}
              </span>
            </div>

            {/* Meta details */}
            <div className="min-w-0 p-3 sm:p-5 flex-1 flex flex-col justify-between">
              <div className="pl-11 sm:pl-0">
                <h3
                  className="font-bold text-slate-900 dark:text-white text-sm sm:text-base mb-1.5 line-clamp-2 break-words leading-6 group-hover:text-blue-600 dark:group-hover:text-cyan-300 transition-colors"
                  title={item.title}
                >
                  {item.title}
                </h3>
                <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 mb-2 sm:mb-3">
                  <User className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <span className="line-clamp-1">
                    {item.authors?.map((a) => a?.name).filter(Boolean).join('، ') || 'نویسنده نامشخص'}
                  </span>
                </div>
              </div>

              <div className="pt-2 sm:pt-3 border-t border-slate-100 dark:border-white/10 flex flex-wrap gap-2 items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1 text-[11px]">
                  <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                  {toPersianDigits(item.publication_year || 'نامشخص')}
                </span>
                {item.file_type && <span className="text-[11px] font-bold uppercase sm:hidden">{item.file_type}</span>}
                <span className="text-blue-600 dark:text-cyan-400 font-medium inline-flex items-center gap-1">
                  <span>مشاهده</span>
                  <ArrowLeft className="resource-arrow w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </Link>
          <FavoriteButton book={item} onRemove={onRemove} className="absolute left-2 top-2 sm:left-auto sm:right-3 sm:top-3" />
        </div>
      ))}
    </div>
  )
}
