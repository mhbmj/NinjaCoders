import LoadingDots from './LoadingDots'
import ConfirmDialog from './ConfirmDialog'
import toast from 'react-hot-toast'
import React, { useRef, useState } from 'react'
import { Archive } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import { toPersianDigits } from '../utils/digits'

export default function ArchiveResourceButton({ resource, onArchived, onRefresh }) {
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const missingVersion = !Number.isInteger(resource.version) || resource.version < 1
  const needsRefresh = missingVersion || conflict
  const requestInFlight = useRef(false)
  const title = toPersianDigits(resource.title || 'منبع بدون عنوان')

  const archive = async () => {
    if (requestInFlight.current) return
    if (needsRefresh) {
      setConfirming(false)
      onRefresh()
      return
    }

    requestInFlight.current = true
    setPending(true)
    setError('')
    try {
      const { data } = await axiosClient.delete(`/resources/${resource.id}/`, { data: { version: resource.version } })
      setConfirming(false)
      toast.success(`«${title}» بایگانی شد.`)
      onArchived(resource.id, data?.version)
    } catch (failure) {
      if (failure.response?.status === 409 || failure.response?.data?.code === 'invalid_version') {
        setConflict(true)
      } else {
        setError('بایگانی منبع انجام نشد. دوباره تلاش کنید.')
      }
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
        <ConfirmDialog title="بایگانی منبع" action={needsRefresh ? 'دریافت نسخهٔ جدید' : 'تأیید بایگانی'} kind="archive" busy={pending}
          error={needsRefresh
            ? 'نسخهٔ منبع تغییر کرده یا در دسترس نیست. پیش از بایگانی، اطلاعات جدید را بررسی کنید.'
            : error}
          onCancel={() => { setConfirming(false); setError('') }} onConfirm={archive}>
          با بایگانی «{title}»، این منبع از کاتالوگ عمومی خارج می‌شود.
        </ConfirmDialog>
      )}
    </div>
  )
}
