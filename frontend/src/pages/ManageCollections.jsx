import LoadingDots from '../components/LoadingDots'
import FeedbackPanel from '../components/FeedbackPanel'
import ConfirmDialog from '../components/ConfirmDialog'
import React, { useEffect, useRef, useState } from 'react'
import { FolderOpen, Tags, LockKeyhole, Plus } from 'lucide-react'
import ActionIcon from '../components/ActionIcon'
import client from '../api/axiosClient'
import useLookupOptions from '../hooks/useLookupOptions'
import { toPersianDigits } from '../utils/digits'

const types = {
  collections: { label: 'مجموعه', plural: 'مجموعه‌ها', icon: FolderOpen, path: '/collections/' },
  tags: { label: 'برچسب', plural: 'برچسب‌ها', icon: Tags, path: '/tags/' },
}
const outline = 'glass-btn-secondary'
const primary = 'glass-btn-primary'
const danger = 'text-rose-700 dark:text-rose-300'
const matches = (text, query) => String(text ?? '').toLowerCase().includes(query.trim().toLowerCase())

function errorText(error) {
  const { status, data } = error.response ?? {}
  if (status === 403) return 'اجازهٔ انجام این عملیات را ندارید.'
  if (status === 404) return 'سرویس یا مورد انتخاب‌شده در دسترس نیست.'
  const message = Object.values(data?.errors ?? {}).flat()[0] || data?.detail
  if (typeof message === 'string' && /[آ-ی]/.test(message)) return message
  if (status === 409) return 'اطلاعات تکراری است یا با رکوردهای دیگر تداخل دارد.'
  return 'درخواست انجام نشد. دوباره تلاش کنید.'
}

function ResourcePicker({ ids, setIds, retry }) {
  const [resources, status] = useLookupOptions('/resources/')
  const [query, setQuery] = useState('')
  const visible = resources.filter(row => matches(row.title, query) || matches(row.id, query))
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="font-bold">منابع مرتبط ({toPersianDigits(ids.length)})</legend>
      {status === 'loading' ? <LoadingDots label="در حال دریافت منابع…" /> :
        status === 'error' ? <p className={danger} role="alert">فهرست منابع دریافت نشد. ارتباط‌های قبلی حفظ می‌شوند. <button type="button" className={outline} onClick={retry}>تلاش مجدد</button></p> :
        <>
          <input type="search" className="glass-field" aria-label="جست‌وجو در منابع" placeholder="عنوان یا شناسهٔ منبع"
            value={query} onChange={event => setQuery(event.target.value)} />
          <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-white/10">
            {!visible.length && <p className="p-3">منبعی پیدا نشد.</p>}
            {visible.map(row => (
              <label key={row.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-indigo-50 dark:hover:bg-slate-800">
                <input type="checkbox" className="size-4 shrink-0 accent-indigo-600" checked={ids.includes(row.id)}
                  onChange={event => setIds(event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} />
                <span className="break-words">{row.title || 'بدون عنوان'}</span>
                <span className="ms-auto text-xs" dir="ltr">#{toPersianDigits(row.id)}</span>
              </label>
            ))}
          </div>
        </>}
    </fieldset>
  )
}

function Editor({ type, item, close, saved, busy, run, error }) {
  const tag = type === types.tags
  const [title, setTitle] = useState(item.title ?? '')
  const [description, setDescription] = useState(item.description ?? '')
  const [confidential, setConfidential] = useState(item.is_confidential ?? false)
  const [slug, setSlug] = useState(item.slug ?? '')
  const initial = item.resource_ids ?? item.resources?.map(row => row.id ?? row)
  const [ids, setIds] = useState(initial ?? [])
  const [invalid, setInvalid] = useState({})
  const [retry, setRetry] = useState(0)

  function submit(event) {
    event.preventDefault()
    const issues = {}
    if (!title.trim()) issues.title = 'عنوان را وارد کنید.'
    if (tag && !/^[\p{L}\p{N}_-]+$/u.test(slug.trim())) issues.slug = 'نامک فقط شامل حرف، عدد، خط تیره و زیرخط باشد.'
    setInvalid(issues)
    if (Object.keys(issues).length) return
    const body = tag ? { title: title.trim(), slug: slug.trim() } :
      { title: title.trim(), description: description.trim(), is_confidential: confidential }
    // Never replace existing relationships if the detail API omitted them.
    if (!item.id || (initial && (ids.length !== initial.length || ids.some(id => !initial.includes(id))))) {
      body.resource_ids = ids
    }
    run(async () => {
      if (item.id) await client.patch(type.path + item.id + '/', body)
      else await client.post(type.path, body)
      saved(type.label + (item.id ? ' ویرایش شد.' : ' ایجاد شد.'))
    })
  }

  return (
    <form onSubmit={submit} className="glass-card p-5 sm:p-7">
      <fieldset disabled={busy} className="min-w-0 space-y-5 text-sm">
        <h2 className="text-xl font-black">{item.id ? 'ویرایش ' + type.label : type.label + ' جدید'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="entry-title" className="font-bold">عنوان {type.label}</label>
            <input id="entry-title" autoFocus maxLength={tag ? 50 : 200} value={title}
              aria-invalid={Boolean(invalid.title)} className={'glass-field mt-2 ' + (invalid.title ? 'glass-field-invalid' : '')}
              onChange={event => { setTitle(event.target.value); setInvalid({ ...invalid, title: '' }) }} />
            {invalid.title && <p role="alert" className={danger}>{invalid.title}</p>}
          </div>
          {tag ? <div>
            <label htmlFor="entry-slug" className="font-bold">نامک</label>
            <input id="entry-slug" dir="auto" maxLength={50} value={slug} aria-invalid={Boolean(invalid.slug)}
              className={'glass-field mt-2 ' + (invalid.slug ? 'glass-field-invalid' : '')}
              onChange={event => { setSlug(event.target.value); setInvalid({ ...invalid, slug: '' }) }} />
            {invalid.slug && <p role="alert" className={danger}>{invalid.slug}</p>}
          </div> : (
            <label className="flex items-center gap-2 sm:mt-6">
              <input type="checkbox" className="size-4 accent-indigo-600" checked={confidential}
                onChange={event => setConfidential(event.target.checked)} />
              مجموعهٔ محرمانه
            </label>
          )}
        </div>
        {!tag && <label className="block font-bold">توضیحات
          <textarea rows={3} className="glass-field mt-2" value={description} onChange={event => setDescription(event.target.value)} />
        </label>}
        {item.id && !initial ? <p role="status">اطلاعات عضویت منابع از سرور دریافت نشد. فقط مشخصات قابل ویرایش است.</p> :
          <ResourcePicker key={retry} ids={ids} setIds={setIds} retry={() => setRetry(retry + 1)} />}
        {error && <p role="alert" className={danger}>{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button className={primary}>{busy ? <><LoadingDots inline /> در حال ذخیره…</> : item.id ? 'ذخیره تغییرات' : 'ایجاد ' + type.label}</button>
          <button type="button" className={outline} onClick={close}>انصراف</button>
        </div>
      </fieldset>
    </form>
  )
}

function Manager({ type, busy, setBusy }) {
  const [list, setList] = useState(null)
  const [query, setQuery] = useState('')
  const [revision, setRevision] = useState(0)
  const [editor, setEditor] = useState(null)
  const [remove, setRemove] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const lock = useRef(false)
  const Icon = type.icon
  const visible = list?.rows?.filter(row => matches(row.title, query) || matches(row.slug, query))

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let page = 1
    async function load() {
      const rows = []
      for (; ; page++) {
        const { data } = await client.get(type.path, { params: { page }, signal, inlineFeedback: true })
        if (signal.aborted) return
        const batch = Array.isArray(data) ? data : data.results
        if (!Array.isArray(batch) || (!batch.length && data.next)) throw new Error('Invalid list')
        rows.push(...batch)
        if (!data.next) break
      }
      setList({ rows })
    }
    load().catch(reason => {
      if (!signal.aborted) setList(reason.response?.status === 404 && page === 1
        ? { unavailable: true } : { error: errorText(reason), forbidden: reason.response?.status === 403 })
    })
    return () => controller.abort()
  }, [type, revision])

  function refresh() {
    setList(null)
    setRevision(value => value + 1)
  }

  function close() {
    setEditor(null)
    setRemove(null)
    setError('')
    setSuccess('')
  }

  function saved(message) {
    close()
    setQuery('')
    setSuccess(message)
    refresh()
  }

  async function run(action) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await action()
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  if (list?.unavailable) return (
    <p role="status" className="glass-card p-5">مدیریت {type.plural} در حال توسعه است. پس از راه‌اندازی سرویس می‌توانید این بخش را ویرایش کنید.</p>
  )
  if (editor) return <Editor {...{ type, item: editor, close, saved, busy, run, error }} />

  return (
    <section className="glass-card relative space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input type="search" aria-label={'جست‌وجو در ' + type.plural} placeholder={'جست‌وجو در ' + type.plural}
          className="glass-field min-w-0 flex-1" value={query} disabled={busy || !!remove}
          onChange={event => setQuery(event.target.value)} />
        <button className={primary} disabled={busy || !!remove || !list || !!list.error}
          onClick={() => { close(); setEditor({}) }}><Plus size={18} />{type.label} جدید</button>
      </div>
      {success && <p role="status" className="text-emerald-800 dark:text-emerald-300">{success}</p>}
      {!remove && error && <p role="alert" className={danger}>{error}</p>}
      {busy && !remove && <LoadingDots label="در حال دریافت مشخصات…" className="absolute inset-0 z-10 !mt-0 rounded-[inherit] bg-white/70 backdrop-blur-sm dark:bg-slate-950/70" />}
      {!list ? <LoadingDots label="در حال دریافت…" /> : list.error ? (
        <FeedbackPanel kind={list.forbidden ? 'forbidden' : 'error'} message={list.error}>
          <button className={outline} onClick={refresh}>تلاش مجدد</button>
        </FeedbackPanel>
      ) : !visible.length ? <FeedbackPanel message={query ? 'نتیجه‌ای پیدا نشد.' : type === types.tags ? 'هنوز برچسبی ثبت نشده است.' : 'هنوز مجموعه‌ای ثبت نشده است.'} /> :
        <ul className="divide-y divide-slate-200 dark:divide-white/10">
          {visible.map(row => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 py-4">
              <Icon size={21} className="text-indigo-600 dark:text-cyan-300" />
              <div className="min-w-0 flex-1 break-words">
                <h2 className="font-bold">{row.title}</h2>
                {row.slug && <span className="text-sm" dir="auto">{row.slug}</span>}
                {row.is_confidential && <span className="mt-1 flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300"><LockKeyhole size={13} />محرمانه</span>}
              </div>
              {remove === row.id && (
                <ConfirmDialog title={'حذف ' + type.label} action="تأیید حذف" busy={busy} error={error}
                  onCancel={close} onConfirm={() => run(async () => {
                    await client.delete(type.path + row.id + '/')
                    saved(type.label + ' حذف شد.')
                  })}>
                  {type.label} «{row.title}» حذف شود؟ این کار قابل بازگشت نیست.
                </ConfirmDialog>
              )}
                <div className="flex gap-2">
                  <ActionIcon action="edit" label={'ویرایش ' + row.title} disabled={busy || !!remove}
                    onClick={() => run(async () => {
                      const { data } = await client.get(type.path + row.id + '/')
                      if (data?.id !== row.id) throw new Error('Invalid detail')
                      setEditor(data)
                    })} />
                  <ActionIcon action="delete" label={'حذف ' + row.title} disabled={busy}
                    onClick={() => { close(); setRemove(row.id) }} />
                </div>
            </li>
          ))}
        </ul>}
    </section>
  )
}

export default function ManageCollections() {
  const [active, setActive] = useState('collections')
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">مجموعه‌ها و برچسب‌ها</h1>
      <div className="flex gap-2">
        {Object.entries(types).map(([key, { icon: Icon, plural }]) => (
          <button key={key} disabled={busy} aria-pressed={key === active} className={key === active ? primary : outline}
            onClick={() => setActive(key)}><Icon size={18} />{plural}</button>
        ))}
      </div>
      <Manager key={active} type={types[active]} busy={busy} setBusy={setBusy} />
    </div>
  )
}
