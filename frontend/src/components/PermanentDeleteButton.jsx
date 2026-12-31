import React, { useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import axiosClient from '../api/axiosClient'
import ConfirmDialog from './ConfirmDialog'

export default function PermanentDeleteButton({ resource, refresh }) {
  const [target, setTarget] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const title = resource.title || 'منبع بدون عنوان'

  async function remove() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const { data } = await axiosClient.delete('/resources/' + target.id + '/permanent/', {
        data: { version: target.version, confirm: true },
      })
      setTarget(null)
      refresh(data?.code === 'cleanup_failed' ? data.detail : 'منبع به‌صورت دائمی حذف شد.')
    } catch (failure) {
      const { status, data } = failure.response ?? {}
      if (data?.code === 'resource_protected') {
        setError(data.detail)
      } else if (status === 409 || status === 404 || data?.code === 'invalid_version') {
        setTarget(null)
        refresh('منبع تغییر کرده یا حذف شده است. فهرست به‌روز شد.')
      } else {
        setError(status === 403 ? 'فقط مدیر کل اجازهٔ حذف دائمی دارد.' : 'حذف تأیید نشد. فهرست را به‌روز کنید.')
      }
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <>
    <button type="button" className="glass-btn-danger size-11 p-0"
      title={'حذف دائمی ' + title} aria-label={'حذف دائمی ' + title}
      disabled={!Number.isInteger(resource.version) || resource.version < 1 || busy}
      onClick={() => { setError(''); setTarget({ id: resource.id, title, version: resource.version }) }}>
      <Trash2 size={18} aria-hidden="true" />
    </button>
    {target && <ConfirmDialog title="حذف دائمی منبع" action="تأیید حذف دائمی" busy={busy}
      error={error} onCancel={() => setTarget(null)} onConfirm={remove}>
      «{target.title}» (شناسهٔ {target.id}) همراه با فایل اصلی، جلد، مجوزهای اختصاصی این منبع و
      ارتباط آن با مجموعه‌ها و علاقه‌مندی‌ها حذف می‌شود. این کار قابل بازگشت نیست.
    </ConfirmDialog>}
  </>
}
