import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Camera, Check, ImagePlus, Trash2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import LoadingDots from './LoadingDots'

const types = ['image/jpeg', 'image/png', 'image/webp']

function AvatarDialog({ avatar, initial, onClose }) {
  const { updateProfile } = useAuth()
  const dialog = useRef(null)
  const input = useRef(null)
  const [selection, setSelection] = useState(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const preview = selection?.url || avatar

  useLayoutEffect(() => {
    const node = dialog.current
    const overflow = document.body.style.overflow
    node.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = overflow
    }
  }, [])

  useEffect(() => () => {
    if (selection) URL.revokeObjectURL(selection.url)
  }, [selection])

  function choose(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setSelection(null)
    if (!file.size || !types.includes(file.type)) return setError('یک عکس JPG، PNG یا WebP انتخاب کنید.')
    if (file.size > 5 * 1024 * 1024) return setError('حجم عکس نباید بیشتر از ۵ مگابایت باشد.')
    setError('')
    setSelection({ file, url: URL.createObjectURL(file) })
  }

  async function save() {
    if (busy || (!selection && !removing)) return
    setBusy(true)
    setError('')
    try {
      await updateProfile({ avatar: removing ? null : selection.file })
      toast.success(removing ? 'عکس پروفایل حذف شد.' : 'عکس پروفایل ذخیره شد.')
      onClose()
    } catch (err) {
      const detail = err.response?.data?.avatar?.[0]
      setError(/[آ-ی]/.test(detail) ? detail : 'تغییر عکس انجام نشد. دوباره تلاش کنید.')
      setBusy(false)
    }
  }

  return <dialog ref={dialog} dir="rtl" aria-labelledby="avatar-title" aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
    onClick={event => { if (!busy && event.target === dialog.current) onClose() }}
    className="confirm-dialog fixed inset-0 m-auto w-[min(26rem,92vw)] rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-slate-900 dark:text-white">
    <div className="p-5 text-center sm:p-6">
      <div className="flex items-center justify-between">
        <h2 id="avatar-title" className="text-lg font-extrabold">{removing ? 'حذف عکس پروفایل' : 'عکس پروفایل'}</h2>
        <button type="button" aria-label="بستن پنجره" disabled={busy} onClick={onClose}
          className="grid size-11 place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"><X size={20} /></button>
      </div>
      <div className="mx-auto my-6 grid size-32 place-items-center overflow-hidden rounded-full bg-indigo-600 text-4xl font-black text-white ring-4 ring-indigo-100 dark:ring-indigo-400/25">
        {preview ? <img src={preview} alt="پیش‌نمایش عکس پروفایل" className="size-32 bg-white object-cover"
          onError={() => { if (selection) { setSelection(null); setError('عکس قابل نمایش نیست. فایل دیگری انتخاب کنید.') } }} /> : initial}
      </div>
      <p className="mb-5 text-sm leading-7 text-slate-600 dark:text-slate-300">
        {removing ? 'عکس فعلی حذف شود؟ به‌جای آن حرف اول نامتان نمایش داده می‌شود.'
          : <><bdi dir="ltr">JPG / PNG / WebP</bdi> تا ۵ مگابایت<br />تا ۱۶ مگاپیکسل، برش از مرکز</>}
      </p>
      {error && <p role="alert" className="mb-4 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {!removing && <>
        <input hidden ref={input} type="file" accept={types.join(',')} onChange={choose} aria-label="فایل عکس پروفایل" disabled={busy} />
        <button type="button" disabled={busy} onClick={() => input.current.click()}
          className={selection ? 'glass-btn-secondary w-full' : 'glass-btn-primary w-full'}>
          <ImagePlus size={18} aria-hidden="true" />{selection ? 'انتخاب عکس دیگر' : avatar ? 'تغییر عکس' : 'انتخاب عکس'}
        </button>
        {avatar && !selection && <button type="button" disabled={busy} onClick={() => { setError(''); setRemoving(true) }}
          className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-400/10">
          <Trash2 size={17} aria-hidden="true" />حذف عکس
        </button>}
      </>}
      {(selection || removing) && <div className="mt-3 grid grid-cols-2 gap-3">
        <button type="button" disabled={busy} onClick={save}
          className={`${removing ? 'glass-btn-danger' : 'glass-btn-primary'} whitespace-nowrap px-2 sm:px-4`}>
          {busy ? <LoadingDots inline /> : removing ? <Trash2 size={17} /> : <Check size={17} />}
          {removing ? 'تأیید حذف' : 'ذخیره عکس'}
        </button>
        <button type="button" disabled={busy} onClick={onClose} className="glass-btn-secondary">انصراف</button>
      </div>}
    </div>
  </dialog>
}

export default function ProfileAvatar({ avatar, initial, disabled }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" aria-label="مدیریت عکس پروفایل" aria-haspopup="dialog" disabled={disabled}
      onClick={() => setOpen(true)} title={avatar ? 'تغییر یا حذف عکس پروفایل' : 'افزودن عکس پروفایل'}
      className="group relative grid size-16 shrink-0 place-items-center rounded-full bg-gradient-to-bl from-indigo-500 to-indigo-800 text-2xl font-black text-white shadow-lg shadow-indigo-900/15 ring-4 ring-white dark:from-indigo-400 dark:to-indigo-700 dark:ring-white/15 sm:size-20 sm:text-3xl">
      {avatar ? <img src={avatar} alt="" className="size-full rounded-full object-cover" /> : initial}
      <span className="absolute -bottom-1 -left-1 grid size-7 place-items-center rounded-full bg-white text-indigo-700 shadow-md transition-colors group-hover:bg-indigo-50 dark:bg-slate-800 dark:text-cyan-200 dark:group-hover:bg-slate-700 sm:size-8">
        <Camera size={16} aria-hidden="true" />
      </span>
    </button>
    {open && <AvatarDialog avatar={avatar} initial={initial} onClose={() => setOpen(false)} />}
  </>
}
