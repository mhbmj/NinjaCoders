import LoadingDots from '../components/LoadingDots'
import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, RotateCcw, SearchX, CheckCircle2 } from 'lucide-react'
import client from '../api/axiosClient'
import UserDirectory, { DirectoryHeader } from '../components/UserDirectory'
import { roles, states } from '../utils/accountLabels'
import { toPersianDigits } from '../utils/digits'

const fields = [
  ['role', 'نقش', roles],
  ['account_status', 'وضعیت حساب', states],
]
const secondary = 'glass-btn-secondary'
const primary = 'glass-btn-primary'
const alert = 'text-sm text-rose-700 dark:text-rose-300'

function Editor({ account, cancel, saved }) {
  const [values, setValues] = useState({ role: account.role, account_status: account.account_status })
  const [step, setStep] = useState('edit')
  const [errors, setErrors] = useState({})
  const pending = step === 'saving'
  const changes = fields.filter(([key]) => values[key] !== account[key])

  async function save() {
    if (step !== 'confirm' || !changes.length) return
    setStep('saving')
    const payload = Object.fromEntries(changes.map(([key]) => [key, values[key]]))
    try {
      const { data } = await client.patch('/admin/users/' + account.id + '/', payload)
      saved({ ...account, ...payload, role: data?.role ?? values.role, account_status: data?.account_status ?? values.account_status })
    } catch (error) {
      const { status, data } = error.response ?? {}
      const messages = {}
      for (const [key] of fields) {
        const value = data?.errors?.[key]
        if (value) messages[key] = /[آ-ی]/.test(value) ? String(value) : 'مقدار انتخاب‌شده معتبر نیست.'
      }
      if (!Object.keys(messages).length) {
        messages.general = data?.code === 'cannot_modify_self' ? 'امکان تغییر نقش یا وضعیت حساب خودتان وجود ندارد.'
          : status === 404 ? 'این حساب دیگر در دسترس نیست.'
          : status === 403 ? 'اجازهٔ تغییر این حساب را ندارید.'
          : status === 409 ? 'اطلاعات حساب تغییر کرده است. صفحه را تازه کنید.'
          : 'تغییرات ذخیره نشد. دوباره تلاش کنید.'
      }
      setErrors(messages)
      setStep('edit')
    }
  }

  return (
    <div className="mx-4 mb-4 space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 dark:border-indigo-400/30 dark:bg-slate-800 sm:mx-6">
      {step === 'edit' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map(([key, label, options]) => (
            <div key={key}>
              <label htmlFor={key} className="mb-2 block font-semibold">{label}</label>
              <select id={key} className={'glass-field ' + (errors[key] ? 'glass-field-invalid' : '')}
                value={values[key] ?? ''} aria-invalid={Boolean(errors[key])}
                onChange={event => {
                  setValues({ ...values, [key]: event.target.value })
                  setErrors({ ...errors, [key]: '', general: '' })
                }}>
                {!options[values[key]] && <option value={values[key] ?? ''} disabled>نامشخص</option>}
                {Object.entries(options).map(([value, name]) => value === 'GUEST'
                  ? account.role === 'GUEST' && <option key={value} value={value} disabled>{name}</option>
                  : <option key={value} value={value}>{name}</option>)}
              </select>
              {errors[key] && <p role="alert" className={alert}>{errors[key]}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="font-bold">تغییرات حساب <bdi>{account.username}</bdi> ثبت شود؟</p>
          {changes.map(([key, label, options]) => (
            <p key={key}>{label} از «{options[account[key]] || 'نامشخص'}» به «{options[values[key]]}»</p>
          ))}
        </div>
      )}
      {errors.general && <p role="alert" className={alert}>{errors.general}</p>}
      <div className="flex flex-wrap gap-2">
        {step === 'edit' ? (
          <button className={primary} disabled={!changes.length} onClick={() => setStep('confirm')}>ذخیره تغییرات</button>
        ) : (
          <button className={primary} disabled={pending} onClick={save}>{pending ? <><LoadingDots inline /> در حال ذخیره…</> : 'تأیید تغییرات'}</button>
        )}
        <button className={secondary} disabled={pending} onClick={cancel}>انصراف</button>
      </div>
    </div>
  )
}

function UserList({ page, search, role, statusFilter, navigate }) {
  const [result, setResult] = useState(null)
  const [editing, setEditing] = useState(null)
  const [success, setSuccess] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const params = { page, search }
    if (role) params.role = role
    if (statusFilter) params.account_status = statusFilter
    client.get('/admin/users/', { params, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return
        const rows = Array.isArray(data) ? data : data.results
        if (!Array.isArray(rows)) throw new Error('Invalid user list')
        setResult({ rows, next: Boolean(data.next) })
      })
      .catch(error => {
        if (controller.signal.aborted) return
        const status = error.response?.status
        setResult({ error: status === 404 ? 'سرویس مدیریت کاربران هنوز در دسترس نیست.'
          : status === 403 ? 'اجازهٔ مشاهدهٔ کاربران را ندارید.' : 'دریافت کاربران ناموفق بود.' })
      })
    return () => controller.abort()
  }, [page, search, role, statusFilter, attempt])

  if (!result) return <LoadingDots label="در حال دریافت کاربران…" />
  if (result.error) return (
    <div className="flex flex-wrap items-center justify-center gap-3 p-6">
      <p role="alert" className={alert}>{result.error}</p>
      <button className={secondary} onClick={() => { setResult(null); setAttempt(attempt + 1) }}>تلاش دوباره</button>
    </div>
  )

  return (
    <>
      {success && <p role="status" className="flex items-center gap-2 px-6 py-3 text-sm text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={17} />تغییرات ذخیره شد.</p>}
      <UserDirectory accounts={result.rows} editing={editing} edit={id => { setSuccess(false); setEditing(id) }}>
        {account => <Editor account={account} cancel={() => setEditing(null)} saved={updated => {
          if ((role && updated.role !== role) || (statusFilter && updated.account_status !== statusFilter)) {
            setEditing(null)
            setSuccess(true)
            if (page > 1 && result.rows.length === 1) navigate(page - 1)
            else {
              setResult(null)
              setAttempt(value => value + 1)
            }
            return
          }
          setResult({ ...result, rows: result.rows.map(row => row.id === updated.id ? updated : row) })
          setEditing(null)
          setSuccess(true)
        }} />}
      </UserDirectory>
      {!result.rows.length && <p role="status" className="flex flex-col items-center gap-3 py-10 text-slate-600 dark:text-slate-300">
        <SearchX size={32} />کاربری پیدا نشد.
      </p>}
      {(page > 1 || result.next) && (
        <nav className="flex items-center justify-between border-t border-slate-200 p-4 text-sm dark:border-white/10" aria-label="صفحه‌بندی کاربران">
          <button className={secondary} disabled={page === 1 || editing !== null} onClick={() => navigate(page - 1)}>قبلی</button>
          صفحهٔ {toPersianDigits(page)}
          <button className={secondary} disabled={!result.next || editing !== null} onClick={() => navigate(page + 1)}>بعدی</button>
        </nav>
      )}
    </>
  )
}

export default function ManageUsers() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1)
  const search = params.get('search') || ''
  const role = Object.hasOwn(roles, params.get('role')) ? params.get('role') : ''
  const statusFilter = Object.hasOwn(states, params.get('account_status')) ? params.get('account_status') : ''
  function filter(form) {
    const values = new FormData(form)
    values.set('search', values.get('search').trim())
    setParams(Object.fromEntries([...values].filter(([, value]) => value)))
  }

  return (
    <section className="min-w-0 space-y-5">
      <h1 className="text-2xl font-black">مدیریت کاربران</h1>
      <div className="glass-card overflow-hidden">
        <form key={'filters-' + params.toString()} className="grid grid-cols-2 items-center gap-3 px-4 py-5 sm:px-6 md:grid-cols-[minmax(0,1fr)_9rem_9rem]" role="search" onSubmit={event => {
          event.preventDefault()
          filter(event.currentTarget)
        }}>
          <div className="relative col-span-2 min-w-0 md:col-span-1">
            <input name="search" aria-label="جست‌وجوی کاربران" placeholder="جست‌وجوی نام کاربری یا ایمیل" defaultValue={search} className="glass-field pr-11" />
            <button aria-label="جست‌وجو" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-indigo-700 dark:text-cyan-300"><Search size={19} /></button>
          </div>
          {fields.map(([key, label, options]) => (
            <select key={key} name={key} aria-label={'فیلتر ' + label} className="glass-field min-w-0 !px-2 dark:[color-scheme:dark]"
              onChange={event => filter(event.currentTarget.form)} defaultValue={key === 'role' ? role : statusFilter}>
              <option value="">{key === 'role' ? 'همهٔ نقش‌ها' : 'همهٔ وضعیت‌ها'}</option>
              {Object.entries(options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          ))}
          {(search || role || statusFilter) && <button type="button" onClick={() => setParams({})}
            className="col-span-full flex w-fit items-center gap-2 text-sm font-bold text-indigo-700 dark:text-cyan-300">
            <RotateCcw size={15} />پاک کردن فیلترها
          </button>}
        </form>
        <DirectoryHeader action="عملیات" />
        <UserList key={params.toString()} page={page} search={search} role={role} statusFilter={statusFilter}
          navigate={next => setParams({ ...Object.fromEntries(params), page: String(next) })} />
      </div>
    </section>
  )
}
