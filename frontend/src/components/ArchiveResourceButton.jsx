import LoadingDots from './LoadingDots'
import ConfirmDialog from './ConfirmDialog'
import toast from 'react-hot-toast'
import React, { useRef, useState } from 'react'
import { Archive } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { toPersianDigits } from '../utils/digits'

export default function ArchiveResourceButton({ resource, onArchived }) {
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState(false)
  const requestInFlight = useRef(false)
  const title = toPersianDigits(resource.title || 'منبع بدون عنوان')

  const archive = async () => {
    if (requestInFlight.current) return

    requestInFlight.current = true
    setPending(true)
    setError(false)
    try {
      await axiosClient.delete(`/resources/${resource.id}/`)
      setConfirming(false)
      toast.success(`«${title}» بایگانی شد.`)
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
        title={`بایگانی ${title}`}
        disabled={pending}
        onClick={() => setConfirming(true)}
        className="glass-btn-archive size-11 p-0"
      >
        {pending ? <LoadingDots inline label="در حال بایگانی…" /> : <Archive size={18} aria-hidden="true" />}
      </button>
      {confirming && (
        <ConfirmDialog title="بایگانی منبع" action="تأیید بایگانی" kind="archive" busy={pending}
          error={error && 'بایگانی منبع انجام نشد. دوباره تلاش کنید.'}
          onCancel={() => { setConfirming(false); setError(false) }} onConfirm={archive}>
          با بایگانی «{title}»، این منبع از کاتالوگ عمومی خارج می‌شود.
        </ConfirmDialog>
      )}
    </div>
  )
}
