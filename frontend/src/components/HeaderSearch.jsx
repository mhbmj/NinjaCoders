import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, BookOpen, Search, X } from 'lucide-react'
import { fetchCatalog } from '../api/catalog'
import LoadingDots from './LoadingDots'
import ResourceCover from './ResourceCover'

export default function HeaderSearch({ onActivate }) {
  const navigate = useNavigate()
  const input = useRef(null)
  const list = useRef(null)
  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)
  const [response, setResponse] = useState(null)
  const [selection, setSelection] = useState(null)
  const term = value.trim()
  const open = focused && Boolean(term)
  const result = response?.term === term ? response : null
  const books = result?.books ?? []
  const options = [...books.map(book => 'book-' + book.id), 'all']
  const index = options.indexOf(selection)
  const query = term ? new URLSearchParams({ search: term }).toString() : ''

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const data = await fetchCatalog(new URLSearchParams({ search: term }), controller.signal)
        if (!controller.signal.aborted) setResponse({ term, books: data.results.slice(0, 4) })
      } catch {
        if (!controller.signal.aborted) setResponse({ term, error: true })
      }
    }, 200)
    return () => { clearTimeout(timer); controller.abort() }
  }, [open, term])

  useEffect(() => {
    if (open && index >= 0) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [open, index])

  function choose(book) {
    if (book) navigate('/resources/' + book.id, { state: { catalogQuery: query } })
    else navigate({ pathname: '/resources', search: query })
  }

  function handleKey(event) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      setFocused(false)
      setSelection(null)
    } else if (term && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      setFocused(true)
      const count = books.length + 1
      const next = event.key === 'ArrowDown' ? (index + 1) % count : index <= 0 ? count - 1 : index - 1
      setSelection(options[next])
    }
  }

  return (
    <form role="search" dir="rtl" className="relative min-w-0 lg:mx-auto lg:max-w-2xl lg:flex-1"
      onSubmit={event => { event.preventDefault(); choose(open ? books[index] : null) }}>
      <div className="search-bar flex items-center rounded-full border border-slate-200 bg-slate-100/80 px-1 transition-colors focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-500/10 dark:border-slate-500 dark:bg-[#2b3952] dark:text-slate-50 dark:focus-within:border-cyan-300 dark:focus-within:bg-[#344661] dark:focus-within:ring-cyan-300/20">
        <button type="submit" className="grid size-11 shrink-0 place-items-center rounded-full text-indigo-700 dark:text-cyan-300" aria-label="جست‌وجو">
          <Search size={20} />
        </button>
        <input ref={input} role="combobox" aria-label="جست‌وجو در منابع" aria-autocomplete="list"
          aria-expanded={open} aria-controls={open ? 'book-suggestions' : undefined}
          aria-activedescendant={open && index >= 0 ? 'suggestion-' + selection : undefined}
          autoComplete="off" enterKeyHint="search" placeholder="جست‌وجوی کتاب، نویسنده یا موضوع…"
          className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-600 dark:placeholder:text-slate-300"
          value={value} onFocus={() => { onActivate(); setFocused(true) }} onClick={() => setFocused(true)}
          onBlur={() => { setFocused(false); setSelection(null) }}
          onChange={event => { setValue(event.target.value); setSelection(null); setFocused(true) }}
          onKeyDown={handleKey} />
        {value && <button type="button" aria-label="پاک کردن جست‌وجو" className="grid size-11 shrink-0 place-items-center rounded-full"
          onClick={() => { setValue(''); setSelection(null); input.current.focus() }}><X size={17} /></button>}
      </div>
      {open && (
        <div ref={list} onMouseDown={event => event.preventDefault()}
          className="absolute inset-x-0 top-full z-50 mt-2 max-h-[50dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white/95 p-2 text-sm shadow-xl backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/95">
          {!result ? <LoadingDots label="در حال جست‌وجو…" /> : !books.length && (
            <p role="status" className="p-4 text-center">{result.error ? 'دریافت پیشنهادها ممکن نشد.' : 'کتابی پیدا نشد.'}</p>
          )}
          <div id="book-suggestions" role="listbox" aria-label="پیشنهادهای جست‌وجو">
            {books.map((book, i) => (
              <div key={book.id} role="option" id={'suggestion-' + options[i]} aria-selected={index === i} onClick={() => choose(book)}
                className="flex cursor-pointer items-center gap-3 rounded-xl p-2 hover:bg-slate-100 aria-selected:bg-indigo-50 dark:hover:bg-white/10 dark:aria-selected:bg-cyan-400/10">
                <span className="grid h-14 w-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-white text-indigo-600 ring-1 ring-slate-200">
                  <ResourceCover className="h-14 w-11 object-contain" src={book.cover_image} fallback={<BookOpen size={21} />} />
                </span>
                <span className="min-w-0">
                  <strong className="block truncate">{book.title || 'بدون عنوان'}</strong>
                  <span className="mt-1 block truncate text-xs text-slate-600 dark:text-slate-300">
                    {book.authors?.map(author => author.name).filter(Boolean).join('، ') || 'نویسنده نامشخص'}
                  </span>
                </span>
              </div>
            ))}
            <div role="option" id="suggestion-all" aria-selected={index === books.length}
              onClick={() => choose()} className="flex min-h-11 cursor-pointer items-center justify-between rounded-xl px-3 font-bold text-indigo-700 hover:bg-indigo-50 aria-selected:bg-indigo-50 dark:text-cyan-300 dark:hover:bg-white/10 dark:aria-selected:bg-white/10">
              مشاهدهٔ همهٔ نتایج <ArrowLeft size={17} />
            </div>
          </div>
        </div>
      )}
    </form>
  )
}
