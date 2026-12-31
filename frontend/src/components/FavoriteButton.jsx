import React, { useRef, useState } from 'react'
import { Heart, LoaderCircle } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import client from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'

export default function FavoriteButton({ book, onRemove, className = '' }) {
  const { isAuthenticated, loading } = useAuth()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const [saved, setSaved] = useState(Boolean(book.is_favorite))
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  if (book.status && book.status !== 'published') return null

  const active = isAuthenticated && saved
  const label = active ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'
  async function toggle() {
    if (lock.current) return
    if (!isAuthenticated) {
      navigate('/login', { state: { from: pathname + search } })
      return
    }
    const url = `/auth/me/favorites/${book.id}/`
    lock.current = true
    setBusy(true)
    try {
      if (active) await client.delete(url, { inlineFeedback: true })
      else await client.put(url, {}, { inlineFeedback: true })
      setSaved(!active)
      toast.success(active ? 'کتاب از علاقه‌مندی‌ها حذف شد.' : 'کتاب به علاقه‌مندی‌ها اضافه شد.')
      if (active) onRemove?.(book.id)
    } catch (error) {
      toast.error(error.response?.status === 404 ? 'این کتاب دیگر در دسترس نیست.' : 'تغییر علاقه‌مندی‌ها انجام نشد. دوباره تلاش کنید.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <button type="button" aria-pressed={active} disabled={loading || busy} aria-busy={busy}
    aria-label={label + '، ' + book.title} title={isAuthenticated ? label : 'برای ذخیره کتاب وارد شوید'} onClick={toggle}
    className={`grid size-11 shrink-0 place-items-center rounded-full border border-stone-200 bg-white/95 text-slate-600 shadow-sm backdrop-blur transition-colors hover:border-rose-200 hover:text-rose-600 aria-pressed:border-rose-200 aria-pressed:bg-rose-50 aria-pressed:text-rose-600 disabled:cursor-wait dark:border-white/15 dark:bg-slate-900/95 dark:text-slate-200 dark:hover:text-rose-300 dark:aria-pressed:border-rose-400/30 dark:aria-pressed:bg-rose-950 dark:aria-pressed:text-rose-300 ${className}`}>
    {busy ? <LoaderCircle aria-hidden="true" size={19} className="motion-safe:animate-spin" /> :
      <Heart aria-hidden="true" size={20} fill={active ? 'currentColor' : 'none'} strokeWidth={1.9} />}
  </button>
}
