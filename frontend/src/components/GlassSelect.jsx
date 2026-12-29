import React, { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, X } from 'lucide-react'

const normalize = text => String(text).toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c]/g, '')

export default function GlassSelect({
  id, options, value, onSelect, multiple = false, placeholder = 'انتخاب کنید',
  clearLabel, removeLabel = 'حذف', className = 'glass-field', disabled,
  searchable = true, customLabel, ...props
}) {
  const input = useRef(null)
  const menu = useRef(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listId = id + '-options'
  const items = options.map(item => ({
    key: String(item.id ?? item.value), title: item.label || item.name || item.title,
  }))
  if (clearLabel) items.unshift({ key: '', title: clearLabel })
  const selected = multiple ? value : [String(value ?? '')]
  const titleOf = key => items.find(item => item.key === key)?.title ?? key
  const term = normalize(query)
  const matches = term ? items.filter(item => normalize(item.title).includes(term) ||
    (customLabel && normalize(item.key).includes(term))) : items
  if (customLabel && term && !items.some(item => item.key === query.trim())) {
    matches.push({ key: query.trim(), title: customLabel + ' «' + query.trim() + '»' })
  }
  const active = matches[index]

  useLayoutEffect(() => {
    if (!open) return
    const viewport = window.visualViewport
    function place() {
      const box = input.current.getBoundingClientRect()
      const top = viewport?.offsetTop ?? 0
      const below = top + (viewport?.height ?? window.innerHeight) - box.bottom
      Object.assign(menu.current.style, {
        left: box.left + 'px', width: box.width + 'px',
        top: (box.bottom + 6) + 'px',
        maxHeight: Math.max(48, Math.min(280, below - 16)) + 'px',
      })
    }
    function makeRoom() {
      const bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)
      if (bottom - input.current.getBoundingClientRect().bottom < Math.min(240, menu.current.scrollHeight + 16)) {
        input.current.scrollIntoView?.({ block: 'center', behavior: 'instant' })
      }
      place()
    }
    makeRoom()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', makeRoom)
    viewport?.addEventListener('resize', makeRoom)
    viewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', makeRoom)
      viewport?.removeEventListener('resize', makeRoom)
      viewport?.removeEventListener('scroll', place)
    }
  }, [open])

  useLayoutEffect(() => {
    if (open) menu.current.children[index]?.scrollIntoView?.({ block: 'nearest', container: 'nearest' })
  }, [open, index, query])

  function close() {
    setOpen(false)
    setQuery('')
    setIndex(0)
  }

  function show() {
    if (!searchable) setIndex(Math.max(0, items.findIndex(item => selected.includes(item.key))))
    setOpen(true)
  }

  function choose(key) {
    if (disabled || input.current.matches(':disabled')) return
    if (!multiple) {
      onSelect(key)
      close()
      return
    }
    onSelect(selected.includes(key) ? selected.filter(item => item !== key) : [...selected, key])
    if (query) {
      setQuery('')
      setIndex(0)
    }
  }

  function keyDown(event) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setIndex(!matches.length ? 0 : open ? (index + step + matches.length) % matches.length :
        step === 1 ? 0 : matches.length - 1)
      setOpen(true)
    } else if (event.key === 'Enter' || (!searchable && event.key === ' ')) {
      event.preventDefault()
      if (!open) show()
      else if (active) choose(active.key)
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      close()
    }
  }

  return (
    <>
      <div className="relative">
        <input {...props} id={id} ref={input} disabled={disabled} role="combobox" autoComplete="off"
          readOnly={!searchable} aria-autocomplete={searchable ? 'list' : 'none'} aria-expanded={open} aria-controls={open ? listId : undefined}
          aria-activedescendant={open && active ? listId + '-' + index : undefined}
          className={className + ' truncate !pl-10 disabled:opacity-60 ' + (searchable ? 'cursor-text' : 'cursor-pointer select-none')}
          placeholder={open && searchable ? 'جست‌وجو…' : placeholder}
          value={open && searchable ? query : multiple
            ? (searchable ? '' : selected.map(titleOf).join('، ')) : titleOf(selected[0])}
          onFocus={event => { if (searchable) event.target.select() }}
          onClick={() => { if (!open) show(); else if (!searchable) close() }}
          onBlur={close} onKeyDown={keyDown}
          onChange={event => { setOpen(true); setIndex(0); setQuery(event.target.value) }} />
        <ChevronDown aria-hidden="true" size={17} className={'pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 motion-safe:transition-transform ' +
          (open ? 'rotate-180 text-indigo-600 dark:text-cyan-300' : 'text-slate-500 dark:text-slate-300')} />
      </div>
      {multiple && selected.length > 0 && <div className="mt-2 flex flex-wrap gap-2">
        {selected.map(key => <button key={key} type="button" disabled={disabled} aria-label={removeLabel + ' ' + titleOf(key)}
          className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-indigo-50 px-3 text-xs font-bold text-indigo-800 hover:bg-indigo-100 dark:bg-cyan-950 dark:text-cyan-200"
          onClick={() => choose(key)}>{titleOf(key)} <X size={14} /></button>)}
      </div>}
      {open && createPortal(
        <div ref={menu} dir="rtl" id={listId} role="listbox" aria-label={placeholder} aria-multiselectable={multiple || undefined}
          onMouseDown={event => event.preventDefault()}
          className="fixed z-[100] overflow-y-auto overscroll-contain rounded-2xl border border-indigo-100 bg-white/95 p-1.5 text-right text-sm text-slate-900 shadow-xl shadow-indigo-950/15 backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/95 dark:text-slate-100">
          {matches.map(({ key, title }, i) => (
            <div key={key} id={listId + '-' + i} role="option" aria-selected={selected.includes(key)}
              className={'flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 ' +
                (i === index ? 'bg-indigo-100 text-indigo-900 dark:bg-cyan-400/15 dark:text-cyan-100' :
                  'hover:bg-indigo-50 dark:hover:bg-white/10')}
              onMouseMove={() => setIndex(i)} onClick={() => choose(key)}>
              <span className="min-w-0 break-words">{title}</span>
              {multiple && !searchable ? (
                <span aria-hidden="true" className={'grid size-5 shrink-0 place-items-center rounded-md border ' +
                  (selected.includes(key) ? 'border-indigo-700 bg-indigo-700 text-white dark:border-cyan-300 dark:bg-cyan-300 dark:text-slate-950'
                    : 'border-slate-300 dark:border-slate-500')}>
                  {selected.includes(key) && <Check size={14} strokeWidth={3} />}
                </span>
              ) : selected.includes(key) && <Check size={17} className="shrink-0 text-indigo-600 dark:text-cyan-300" />}
            </div>
          ))}
          {!matches.length && <div role="option" aria-disabled="true" className="p-3 text-center">گزینه‌ای پیدا نشد.</div>}
        </div>, document.body)}
    </>
  )
}
