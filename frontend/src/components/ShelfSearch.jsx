import React, { useState } from 'react'
import { Search, X } from 'lucide-react'

export default function ShelfSearch({ term, onSearch, label = 'جست‌وجو در کتابخانه من' }) {
  const [value, setValue] = useState(term)
  return <form role="search" aria-label={label} onSubmit={event => { event.preventDefault(); onSearch(value.trim()) }}
    className="flex w-full min-w-0 items-center rounded-2xl border border-stone-200 bg-white px-1 focus-within:ring-2 focus-within:ring-indigo-400 dark:border-white/15 dark:bg-slate-900 sm:w-80">
    <button className="grid size-11 shrink-0 place-items-center rounded-xl text-indigo-700 hover:bg-indigo-50 dark:text-cyan-200 dark:hover:bg-white/5" aria-label="جست‌وجو"><Search size={19} /></button>
    <input aria-label="جست‌وجوی کتاب یا نویسنده" placeholder="نام کتاب یا نویسنده" maxLength={255} value={value}
      onChange={event => setValue(event.target.value)} className="h-11 min-w-0 grow bg-transparent px-1 text-sm outline-none placeholder:text-slate-500 dark:placeholder:text-slate-400" />
    {(value || term) && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-xl" aria-label="پاک کردن جست‌وجو"
      onClick={() => { setValue(''); onSearch('') }}><X size={17} /></button>}
  </form>
}
