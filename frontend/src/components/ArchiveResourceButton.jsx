import LoadingDots from './LoadingDots'
import React, { useRef, useState } from 'react'
import axiosClient from '../api/axiosClient'
import { toPersianDigits } from '../utils/digits'

export default function ArchiveResourceButton({ resource, onArchived }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const requestInFlight = useRef(false)
  const title = toPersianDigits(resource.title || 'منبع بدون عنوان')

  const archive = async () => {
    if (requestInFlight.current || !window.confirm(`«${title}» بایگانی شود؟ این منبع از کاتالوگ عمومی خارج می‌شود.`)) return

    requestInFlight.current = true
    setPending(true)
    setError(false)
    try {
      await axiosClient.delete(`/resources/${resource.id}/`)
      onArchived(resource.id)
    } catch {
      setError(true)
    } finally {
      requestInFlight.current = false
      setPending(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        aria-label={`بایگانی ${title}`}
        disabled={pending}
        onClick={archive}
        className="min-h-11 rounded-lg border border-amber-300 px-2 text-sm font-bold text-amber-900 hover:bg-amber-50 focus-visible:outline-blue-600 disabled:opacity-60 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-950 sm:px-3"
      >
        {pending ? <><LoadingDots inline /> در حال بایگانی…</> : 'بایگانی'}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-rose-700 dark:text-rose-300">بایگانی منبع انجام نشد. دوباره تلاش کنید.</p>}
    </div>
  )
}
