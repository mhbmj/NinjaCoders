import React from 'react'
import { Search } from 'lucide-react'

export default function CatalogSearch({ search = '', inputRef, onSearch, onLiveSearch }) {
  return (
    <form role="search" className="relative min-w-0 flex-1" onSubmit={event => {
      event.preventDefault()
      onSearch(event.currentTarget.elements.search.value.trim())
    }}>
      <label htmlFor="catalog-search" className="sr-only">جست‌وجو در منابع</label>
      <input id="catalog-search"
        name="search" type="text"
        onChange={event => onLiveSearch?.(event.target.value.trim())}
        ref={inputRef}
        defaultValue={search}
        placeholder="جست‌وجو در عنوان کتاب، پدیدآورنده یا موضوع..."
        className="w-full bg-white/90 dark:bg-slate-900/70 border border-slate-300/80 dark:border-white/20 text-slate-900 dark:text-white placeholder:text-slate-600 dark:placeholder:text-slate-500 text-sm rounded-2xl py-3.5 pr-12 pl-4 backdrop-blur-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-cyan-400/40 focus:border-blue-600 dark:focus:border-cyan-400 transition-all"
      />
      <button type="submit" aria-label="جست‌وجو" className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-blue-700 dark:text-cyan-300 focus-visible:outline-blue-600">
        <Search size={20} />
      </button>
    </form>
  )
}
