import React, { useLayoutEffect, useRef, useState } from 'react'
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import useFormFocus from '../hooks/useFormFocus'
import LoadingDots from './LoadingDots'

const fields = [
  ['current_password', 'رمز عبور فعلی'],
  ['new_password', 'رمز عبور جدید'],
  ['confirm_password', 'تکرار رمز عبور جدید'],
]

const levels = [
  { label: 'خیلی ضعیف', color: 'text-rose-700 dark:text-rose-300' },
  { label: 'متوسط', color: 'text-amber-700 dark:text-amber-300' },
  { label: 'قوی', color: 'text-indigo-700 dark:text-cyan-300' },
  { label: 'بسیار قوی', color: 'text-emerald-700 dark:text-emerald-300' },
]

function passwordRuleError(value) {
  if (!value) return 'رمز جدید را وارد کنید.'
  if (value !== value.trim()) return 'ابتدا و انتهای رمز نباید فاصله باشد.'
  const length = [...value].length
  if (length > 128) return 'رمز باید حداکثر ۱۲۸ نویسه داشته باشد.'
  if (length < 8 || !/\p{L}/u.test(value) || !/\p{Nd}/u.test(value)) {
    return 'رمز باید حداقل ۸ نویسه و شامل حرف و عدد باشد.'
  }
}

// Only keep the estimate and static guidance in state. Django validates the submitted password.
function estimateStrength(value) {
  if (!value) return null
  const error = passwordRuleError(value)
  if (error) return { score: 1, hint: error }
  const length = [...value].length
  const distinct = new Set(value.toLowerCase()).size
  if (distinct < 5 || /^(.{1,8})\1+$/u.test(value) || /^(password|qwerty|123456|abcdef)/i.test(value)) {
    return { score: 1, hint: 'از عبارت‌های رایج و الگوهای تکراری دوری کنید.' }
  }
  const varied = /[\p{P}\p{S}]/u.test(value) || (/\p{Lu}/u.test(value) && /\p{Ll}/u.test(value))
  if (length >= 16 && distinct >= 10 && (varied || length >= 20)) return { score: 4 }
  if (length >= 12 && distinct >= 8) return { score: 3, hint: 'برای تقویت رمز، از یک عبارت طولانی‌تر استفاده کنید.' }
  return { score: 2, hint: 'از دست‌کم ۱۲ نویسه و ترکیب متنوع‌تری استفاده کنید.' }
}

function StrengthMeter({ estimate }) {
  const { label, color } = levels[estimate.score - 1]
  return <div id="password-strength" className="mt-2.5 space-y-1.5 text-xs leading-5">
    <div className="flex items-center justify-between gap-2 font-semibold">
      <span className="text-slate-600 dark:text-slate-300">قدرت تقریبی رمز</span>
      <span className={'font-bold ' + color}>{label}</span>
    </div>
    <div role="meter" aria-label="قدرت رمز عبور جدید" aria-valuemin={0} aria-valuemax={4}
      aria-valuenow={estimate.score} aria-valuetext={label} className={'flex gap-1.5 ' + color}>
      {levels.map((level, index) => <span key={level.label} aria-hidden="true"
        className={'h-1.5 grow rounded-full motion-safe:transition-colors ' +
          (index < estimate.score ? 'bg-current' : 'bg-slate-200 dark:bg-slate-700')} />)}
    </div>
    {estimate.hint && <p className="text-slate-600 dark:text-slate-300">{estimate.hint}</p>}
  </div>
}

function validate({ current_password: current, new_password: next, confirm_password: confirm }) {
  const errors = {}
  if (!current) errors.current_password = 'رمز فعلی را وارد کنید.'
  const error = next && current === next ? 'رمز جدید باید با رمز فعلی متفاوت باشد.' : passwordRuleError(next)
  if (error) errors.new_password = error
  if (!confirm) errors.confirm_password = 'رمز جدید را دوباره وارد کنید.'
  else if (next !== confirm) errors.confirm_password = 'تکرار رمز با رمز جدید یکسان نیست.'
  return errors
}

function PasswordDialog({ onClose }) {
  const { user, changePassword } = useAuth()
  const dialog = useRef(null)
  const locked = useRef(false)
  const [formRef, focusError] = useFormFocus()
  const [visible, setVisible] = useState({})
  const [estimate, setEstimate] = useState(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useLayoutEffect(() => {
    const node = dialog.current
    const overflow = document.body.style.overflow
    node.showModal()
    node.querySelector('#current_password').focus()
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = overflow
    }
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (locked.current) return
    const form = new FormData(event.currentTarget)
    const passwords = Object.fromEntries(fields.map(([key]) => [key, form.get(key)]))
    const invalid = validate(passwords)
    setErrors(invalid)
    if (Object.keys(invalid).length) {
      focusError()
      return
    }
    locked.current = true
    setBusy(true)
    setVisible({})
    try {
      await changePassword(passwords)
      onClose()
      toast.success('رمز عبور تغییر کرد و نشست‌های قبلی بسته شدند.')
    } catch (error) {
      const { data, status } = error.response || {}
      const messages = {}
      for (const [key, label] of fields) {
        const detail = data?.[key]?.[0]
        if (detail) messages[key] = /[آ-ی]/.test(detail) ? detail : label + ' معتبر نیست.'
      }
      if (!Object.keys(messages).length) {
        messages.form = status === 429 ? 'تعداد تلاش‌ها زیاد است. یک دقیقه دیگر دوباره تلاش کنید.'
          : status === 403 || error.message === 'Session changed' ? 'نشست شما تغییر کرده است. دوباره وارد شوید.'
          : 'تغییر رمز تأیید نشد. اتصال خود را بررسی کنید.'
      }
      setErrors(messages)
      setBusy(false)
      locked.current = false
      focusError()
    }
  }

  return <dialog ref={dialog} dir="rtl" aria-labelledby="password-title" aria-describedby="password-sessions"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
    onClick={event => { if (!busy && event.target === dialog.current) onClose() }}
    className="confirm-dialog fixed inset-0 m-auto max-h-[92dvh] w-[min(29rem,94vw)] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-0 text-right text-slate-950 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-slate-900 dark:text-white">
    <form method="post" noValidate ref={formRef} onSubmit={submit} aria-busy={busy} className="p-4 sm:p-7">
      <div className="mb-3 flex items-center gap-3 sm:mb-5">
        <span className="grid size-11 place-items-center rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-cyan-300/10 dark:text-cyan-200">
          <KeyRound size={21} aria-hidden="true" />
        </span>
        <h2 id="password-title" className="grow text-lg font-black">تغییر رمز عبور</h2>
        <button type="button" aria-label="بستن پنجره" disabled={busy} onClick={onClose}
          className="grid size-11 place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"><X size={19} /></button>
      </div>
      <input type="hidden" autoComplete="username" value={user.username} />
      <fieldset disabled={busy} className="min-w-0 space-y-3 sm:space-y-4">
        {fields.map(([key, label]) => <div key={key}>
          <label htmlFor={key} className="mb-2 block text-sm font-semibold">{label}</label>
          <div className="relative">
            <input id={key} name={key} dir="ltr" type={visible[key] ? 'text' : 'password'} required
              autoComplete={key === 'current_password' ? 'current-password' : 'new-password'}
              spellCheck={false} autoCapitalize="none" autoCorrect="off"
              className={'glass-field pl-12 text-right' + (errors[key] ? ' glass-field-invalid' : '')}
              aria-invalid={Boolean(errors[key])}
              aria-describedby={errors[key] ? key + '-error' : key === 'new_password'
                ? (estimate ? 'password-strength' : 'password-hint') : undefined}
              onChange={event => {
                if (key === 'new_password') setEstimate(estimateStrength(event.target.value))
                setErrors(previous => ({
                  ...previous, form: '', [key]: '', ...(key === 'new_password' && { confirm_password: '' }),
                }))
              }} />
            <button type="button" aria-label={(visible[key] ? 'پنهان کردن ' : 'نمایش ') + label}
              onClick={() => setVisible({ ...visible, [key]: !visible[key] })}
              className="absolute inset-y-0 left-0 grid w-11 place-items-center rounded-xl text-slate-500 hover:text-indigo-700 dark:text-slate-300 dark:hover:text-cyan-200">
              {visible[key] ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {errors[key] ? <p id={key + '-error'} role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">{errors[key]}</p>
            : key === 'new_password' && <div aria-live="polite" aria-atomic="true">
              {estimate ? <StrengthMeter estimate={estimate} />
                : <p id="password-hint" className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-300">۸ تا ۱۲۸ نویسه، شامل حرف و عدد</p>}
            </div>}
        </div>)}
      </fieldset>
      <p id="password-sessions" className="mt-4 flex gap-2 rounded-2xl bg-indigo-50 p-3 text-sm leading-6 text-indigo-900 dark:bg-cyan-300/10 dark:text-cyan-100">
        <ShieldCheck className="mt-0.5 shrink-0" size={19} aria-hidden="true" />
        در این مرورگر وارد می‌مانید. نشست‌های دیگر بسته می‌شوند.
      </p>
      {errors.form && <p role="alert" className="mt-4 text-sm text-rose-700 dark:text-rose-300">{errors.form}</p>}
      <div className="mt-4 flex gap-3">
        <button type="submit" disabled={busy} className="glass-btn-primary grow px-2">
          {busy && <LoadingDots inline />}ذخیره رمز جدید
        </button>
        <button type="button" disabled={busy} onClick={onClose} className="glass-btn-secondary">انصراف</button>
      </div>
    </form>
  </dialog>
}

export default function ChangePassword({ disabled }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog"
      className="glass-btn-secondary mt-6 w-full border-indigo-200 bg-indigo-50/50 dark:border-cyan-300/25 dark:bg-cyan-300/5">
      <KeyRound size={17} aria-hidden="true" />تغییر رمز عبور
    </button>
    {open && <PasswordDialog onClose={() => setOpen(false)} />}
  </>
}
