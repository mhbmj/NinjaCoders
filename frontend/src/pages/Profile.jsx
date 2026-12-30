import React, { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AtSign, CalendarDays, Check, ChevronLeft, CreditCard, Mail, Phone } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import useFormFocus from '../hooks/useFormFocus'
import { roles, states } from '../utils/accountLabels'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'
import LoadingDots from '../components/LoadingDots'
import ProfileAvatar from '../components/ProfileAvatar'
import ChangePassword from '../components/ChangePassword'

const fields = [
  { key: 'first_name', label: 'نام', autoComplete: 'given-name' },
  { key: 'last_name', label: 'نام خانوادگی', autoComplete: 'family-name' },
  { key: 'phone_number', label: 'شماره موبایل', autoComplete: 'tel' },
]
const date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long', timeZone: 'Asia/Tehran' })

function LibraryArt() {
  return <svg viewBox="0 0 320 140" aria-hidden="true" fill="none"
    className="pointer-events-none absolute bottom-0 left-0 hidden h-full max-h-36 max-w-[31%] min-[370px]:block min-[480px]:max-w-[40%] sm:left-4 lg:left-10">
    <circle cx="142" cy="106" r="95" className="fill-white/60 dark:fill-indigo-300/10" />
    <circle cx="232" cy="38" r="15" fill="#ffbf6b" />
    <path d="M12 118h293" className="stroke-indigo-300 dark:stroke-indigo-400/50" strokeLinecap="round" />
    <ellipse cx="153" cy="119" rx="131" ry="5" className="fill-indigo-300/25 dark:fill-black/20" />
    <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M154 96H52a11 11 0 0 0 0 22h102z" fill="#383593" />
      <path d="M155 99H96a8 8 0 0 0 0 16h59q-4-8 0-16" fill="#fff3dc" />
      <path d="M98 104h50m-43 5h42" stroke="#ddbf97" />
      <path d="M51 100q-6 7 0 14m6-14q-6 7 0 14" stroke="#a5b4fc" strokeWidth="2" />
      <path d="M70 77h100a9.5 9.5 0 0 1 0 19H70z" fill="#f59062" />
      <path d="M69 80h52a6.5 6.5 0 0 1 0 13H69q3-6 0-13" fill="#fff5df" />
      <path d="M89 85h10v20l-5-4-5 4z" fill="#ea5959" />
      <path d="M146 81q3 5 0 11m6-11q3 5 0 11" stroke="#ffdb9a" strokeWidth="2" />
      <g transform="rotate(-8 144 77)">
        <path d="M146 55H55a11 11 0 0 0 0 22h91z" fill="#7067e9" />
        <path d="M147 58H88a8 8 0 0 0 0 16h59q-4-8 0-16" fill="#fffaf0" />
        <path d="M89 63h51m-43 5h44" stroke="#ddbf97" />
        <path d="M57 66h11" stroke="#d6ceff" strokeWidth="3" />
      </g>
      <path d="M208 93q-2-29 12-51m-11 38q-9-23-23-28m24 37q10-18 29-24" stroke="#30867f" strokeWidth="2" />
      <path d="M212 63q-11-25 16-36-2 23-16 36M208 83q-29-1-35-16 20-5 35 16M218 78q10-26 35-20-9 19-35 20" fill="#379e98" />
      <path d="M201 66q-26-5-24-25 22 4 24 25M217 85q16-10 30-3-15 13-30 3" fill="#66c7ac" />
      <path d="M189 88h42l-5 25q-1 5-6 5h-20q-5 0-6-5z" fill="#ef9868" />
      <path d="M189 88h27l-3 30h-13q-5 0-6-5z" fill="#ffc48e" />
      <rect x="186" y="86" width="48" height="7" rx="3" fill="#ffaf7c" />
      <path d="M157 22v12m-6-6h12M35 42v8m-4-4h8m230 45v10m-5-5h10" stroke="#958bee" strokeWidth="2.5" />
    </g>
  </svg>
}

function ProfileHeader({ user, busy }) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username
  return <header className="relative flex items-center gap-4 overflow-hidden bg-gradient-to-l from-[#f6f5ff] to-[#e6e5ff] px-5 py-6 dark:from-[#202841] dark:to-[#31305d] sm:gap-6 sm:px-9 sm:py-8 lg:px-11">
    <LibraryArt />
    <ProfileAvatar key={user.id} avatar={user.avatar} initial={name?.charAt(0).toUpperCase()} disabled={busy} />
    <div className="min-w-0 min-[370px]:max-w-[42%]">
      <h2 className="text-xl font-black leading-relaxed [overflow-wrap:anywhere] sm:text-2xl"><bdi>{name}</bdi></h2>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-slate-600 dark:text-slate-300">
        <span>{roles[user.role]}</span>
        <span className="h-3 border-s border-indigo-200 dark:border-white/25" />
        <span className="inline-flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${user.account_status === 'active' ? 'bg-emerald-500' : 'bg-amber-500'}`} />{states[user.account_status]}
        </span>
      </div>
    </div>
  </header>
}

function AccountDetails({ user, busy }) {
  const details = [
    [AtSign, 'نام کاربری', user.username],
    [Mail, 'ایمیل', user.email],
    [CalendarDays, 'تاریخ عضویت', user.date_joined && date.format(new Date(user.date_joined))],
  ]
  return <aside aria-labelledby="account-details" className="min-w-0 border-t border-slate-200 pt-6 dark:border-white/10 md:border-s md:border-t-0 md:ps-8 md:pt-0 lg:ps-10">
    <h2 id="account-details" className="text-lg font-extrabold">مشخصات حساب</h2>
    <dl className="mt-5 grid gap-5 md:mt-7 md:gap-7">
      {details.map(([Icon, label, value]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 md:block">
        <dt className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Icon size={17} aria-hidden="true" />{label}
        </dt>
        <dd className="min-w-0 max-w-full text-sm font-semibold [overflow-wrap:anywhere] md:mt-1.5 md:ps-6 md:text-base"><bdi>{value || '—'}</bdi></dd>
      </div>)}
    </dl>
    <ChangePassword key={user.id} disabled={busy} />
  </aside>
}

function editable(user) {
  return { first_name: user.first_name || '', last_name: user.last_name || '', phone_number: user.phone_number || '' }
}

function ProfileForm({ user, busy, setBusy }) {
  const { updateProfile } = useAuth()
  const [values, setValues] = useState(() => editable(user))
  const [errors, setErrors] = useState({})
  const [formRef, focusError] = useFormFocus()
  const lock = useRef(false)
  const original = editable(user)
  const changes = Object.fromEntries(Object.entries(values)
    .map(([key, value]) => [key, value.trim()])
    .filter(([key, value]) => value !== original[key]))
  const dirty = Object.keys(changes).length > 0

  async function submit(event) {
    event.preventDefault()
    if (!dirty || lock.current) return
    if (changes.phone_number && !/^09[0-9]{9}$/.test(changes.phone_number)) {
      setErrors({ phone_number: 'شماره موبایل باید با ۰۹ شروع شود و ۱۱ رقم باشد.' })
      focusError()
      return
    }
    lock.current = true
    setBusy(true)
    setErrors({})
    try {
      setValues(editable(await updateProfile(changes)))
      toast.success('تغییرات پروفایل ذخیره شد.')
    } catch (error) {
      const invalid = {}
      for (const { key, label } of fields) {
        const detail = error.response?.data?.[key]?.[0]
        if (detail) invalid[key] = /[آ-ی]/.test(detail) ? detail : label + ' معتبر نیست.'
      }
      if (Object.keys(invalid).length) {
        setErrors(invalid)
        focusError()
      } else {
        setErrors({ form: error.response?.status === 403 || error.message === 'Session changed'
          ? 'وضعیت حساب تغییر کرده است. دوباره وارد شوید.'
          : 'تغییرات ذخیره نشد. دوباره تلاش کنید.' })
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <form ref={formRef} noValidate onSubmit={submit} className="min-w-0">
    <h2 className="text-lg font-extrabold">
      ویرایش اطلاعات شخصی
    </h2>
    <fieldset disabled={busy} className="mt-5 grid min-w-0 gap-5 sm:mt-7 sm:grid-cols-2">
      {fields.map(({ key, label, autoComplete }) => {
        const phone = key === 'phone_number'
        return <div key={key} className={phone ? 'sm:col-span-2' : 'min-w-0'}>
          <label htmlFor={key} className="mb-2 block text-sm font-semibold">{label}</label>
          <div className="relative">
            {phone && <Phone size={17} className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-slate-500 dark:text-slate-300" aria-hidden="true" />}
            <input id={key} name={key} type={phone ? 'tel' : 'text'} autoComplete={autoComplete}
              dir={phone ? 'ltr' : 'auto'} maxLength={phone ? 20 : 150}
              className={'glass-field' + (phone ? ' pl-11 text-right' : '') + (errors[key] ? ' glass-field-invalid' : '')}
              value={phone ? toPersianDigits(values[key]) : values[key]}
              aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? key + '-error' : phone ? 'phone-hint' : undefined}
              onChange={event => {
                const text = event.target.value
                setValues({ ...values, [key]: phone ? toAsciiDigits(text) : text })
                setErrors({ ...errors, form: '', [key]: '' })
              }} />
          </div>
          {errors[key] ? <p id={key + '-error'} role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">{errors[key]}</p>
            : phone && <p id="phone-hint" className="mt-2 text-xs leading-6 text-slate-600 dark:text-slate-300">برای حذف شماره، این قسمت را خالی بگذارید.</p>}
        </div>
      })}
    </fieldset>
    {errors.form && <p role="alert" className="mt-4 text-sm text-rose-700 dark:text-rose-300">{errors.form}</p>}
    <div className="mt-6 flex flex-row-reverse flex-wrap justify-end gap-2 sm:mt-8 sm:gap-4">
      <button type="button" className="glass-btn-secondary grow border-transparent px-3 text-slate-600 disabled:opacity-70 dark:border-transparent dark:text-slate-300 sm:grow-0" disabled={busy || !dirty}
        onClick={() => { setValues(original); setErrors({}) }}>انصراف</button>
      <button type="submit" className="glass-btn-primary grow px-3 disabled:opacity-75 sm:grow-0 sm:px-6" disabled={busy || !dirty}>
        {busy ? <LoadingDots inline /> : <Check size={18} aria-hidden="true" />} ذخیره تغییرات
      </button>
    </div>
  </form>
}

export default function Profile() {
  const { user } = useAuth()
  const [busy, setBusy] = useState(false)
  return <div dir="rtl" className="mx-auto max-w-6xl px-3 pt-4 text-slate-900 dark:text-slate-100 sm:px-6 sm:pt-8">
    <div className="mb-4 flex items-center justify-between gap-2 sm:mb-6">
      <h1 className="text-xl font-black sm:text-3xl">پروفایل من</h1>
      <Link to="/subscriptions" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-bold text-indigo-700 hover:text-indigo-900 dark:text-cyan-300 dark:hover:text-cyan-100">
        <CreditCard size={18} aria-hidden="true" />اشتراک من<ChevronLeft size={16} aria-hidden="true" />
      </Link>
    </div>
    <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-[0_12px_42px_-22px_rgba(42,36,96,0.18)] dark:border-white/10 dark:bg-slate-900">
      <ProfileHeader user={user} busy={busy} />
      <div className="grid gap-7 p-5 sm:gap-8 sm:p-9 md:grid-cols-[minmax(0,2fr)_minmax(14rem,1fr)] lg:gap-10 lg:p-11">
        <ProfileForm key={user.id} user={user} busy={busy} setBusy={setBusy} />
        <AccountDetails user={user} busy={busy} />
      </div>
    </div>
  </div>
}
