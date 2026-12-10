import React, { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import axiosClient from '../api/axiosClient'
import useLookupOptions from '../hooks/useLookupOptions'
import { toPersianDigits } from '../utils/digits'
import { LANGUAGE_OPTIONS } from '../utils/resourceValidation'

const fieldClass = 'mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus-visible:outline-blue-600 disabled:opacity-70 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100'
const secondary = 'inline-flex min-h-11 items-center rounded-xl px-3 font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-blue-600 dark:text-cyan-300 dark:hover:bg-slate-800'

function EditForm({ resource, detailPath, detailState }) {
  const [values, setValues] = useState(() => ({
    title: resource.title ?? '',
    description: resource.description ?? '',
    publication_year: toPersianDigits(resource.publication_year ?? ''),
    isbn: toPersianDigits(resource.isbn ?? ''),
    language: resource.language ?? '',
    category: String(resource.category ?? ''),
    publisher: String(resource.publisher ?? ''),
    authors: (resource.authors ?? []).map(author => String(author.id)),
  }))
  const [categories, categoryStatus] = useLookupOptions('/categories/')
  const [publishers, publisherStatus] = useLookupOptions('/publishers/')
  const [authors, authorStatus] = useLookupOptions('/authors/')
  const authorOptions = new Map((resource.authors ?? []).map(author => [author.id, author.name]))
  authors.forEach(author => authorOptions.set(author.id, author.name))

  const update = event => {
    const { name, value, multiple, selectedOptions } = event.target
    const next = multiple ? Array.from(selectedOptions, option => option.value) : value
    setValues(current => ({ ...current, [name]: next }))
  }

  return (
    <form className="space-y-5" onSubmit={event => event.preventDefault()}>
      <label className="block text-sm font-semibold">
        عنوان
        <input name="title" className={fieldClass} value={values.title} onChange={update} />
      </label>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          سال انتشار
          <input name="publication_year" inputMode="numeric" dir="ltr" className={fieldClass} value={values.publication_year} onChange={update} />
        </label>
        <label className="block text-sm font-semibold">
          شابک
          <input name="isbn" dir="ltr" className={fieldClass} value={values.isbn} onChange={update} />
        </label>
        <label className="block text-sm font-semibold">
          زبان
          <select name="language" className={fieldClass} value={values.language} onChange={update}>
            <option value="">انتخاب زبان</option>
            {values.language && !LANGUAGE_OPTIONS.some(option => option.value === values.language) && (
              <option value={values.language}>{values.language}</option>
            )}
            {LANGUAGE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        {[
          { name: 'category', label: 'دسته‌بندی', options: categories, status: categoryStatus },
          { name: 'publisher', label: 'ناشر', options: publishers, status: publisherStatus },
        ].map(({ name, label, options, status }) => (
          <div key={name}>
            <label className="block text-sm font-semibold">
              {label}
              <select name={name} className={fieldClass} value={values[name]} onChange={update} disabled={status !== 'ready'}>
                <option value="">بدون {label}</option>
                {values[name] && !options.some(option => String(option.id) === values[name]) && (
                  <option value={values[name]}>{label} {toPersianDigits(values[name])}</option>
                )}
                {options.map(option => <option key={option.id} value={option.id}>{option.name || option.title}</option>)}
              </select>
            </label>
            {status === 'error' && <p role="status" className="mt-1 text-sm">فهرست {label} دریافت نشد.</p>}
          </div>
        ))}
        <label className="block text-sm font-semibold">
          نویسندگان
          <select name="authors" multiple size={3} className={fieldClass} value={values.authors} onChange={update} disabled={authorStatus !== 'ready'}>
            {Array.from(authorOptions, ([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {authorStatus === 'error' && <p role="status" className="text-sm">فهرست نویسندگان دریافت نشد.</p>}
      </div>

      <label className="block text-sm font-semibold">
        توضیحات
        <textarea name="description" rows={4} className={fieldClass} value={values.description} onChange={update} />
      </label>

      <p id="edit-save-status" className="text-sm text-slate-700 dark:text-slate-300">
        ذخیرهٔ تغییرات بعد از اتصال سرویس ویرایش فعال می‌شود.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled aria-describedby="edit-save-status" className="min-h-11 rounded-xl bg-slate-200 px-4 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          ذخیره تغییرات
        </button>
        <Link to={detailPath} state={detailState} className={secondary}>انصراف</Link>
      </div>
    </form>
  )
}

function ResourceEditor({ id, detailState }) {
  const [resource, setResource] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const detailPath = `/resources/${id}`

  useEffect(() => {
    const controller = new AbortController()
    axiosClient.get(`/resources/${id}/`, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResource(data)
    }).catch(error => {
      if (controller.signal.aborted) return
      setError(error.response?.status === 404 ? 'منبع پیدا نشد.' : 'دریافت اطلاعات منبع ممکن نشد.')
    })
    return () => controller.abort()
  }, [id, attempt])

  return (
    <div dir="rtl" className="mx-auto max-w-3xl px-3 sm:px-6">
      <section className="glass-card p-5 text-slate-900 dark:text-slate-100 sm:p-8">
        <Link to={detailPath} state={detailState} className={secondary}>بازگشت به جزئیات</Link>
        <h1 className="mb-6 mt-2 text-2xl font-bold">ویرایش منبع</h1>
        {error ? (
          <div>
            <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>
            <button type="button" className={secondary} onClick={() => {
              setError('')
              setAttempt(current => current + 1)
            }}>تلاش دوباره</button>
          </div>
        ) : resource ? (
          <EditForm resource={resource} detailPath={detailPath} detailState={detailState} />
        ) : (
          <p role="status">در حال دریافت اطلاعات منبع…</p>
        )}
      </section>
    </div>
  )
}

export default function EditResource() {
  const { id } = useParams()
  const { state } = useLocation()
  return <ResourceEditor key={id} id={id} detailState={state} />
}
