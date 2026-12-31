import React, { useEffect, useRef, useState } from 'react'
import { Files, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import axiosClient from '../api/axiosClient'
import { toPersianDigits as fa } from '../utils/digits'
import { validateDocumentFile } from '../utils/resourceValidation'

function explain(error) {
  const { status, data } = error.response ?? {}
  if (!status) return 'ارتباط قطع شد. پیش از ارسال مجدد، فهرست منابع را بررسی کنید.'
  if (status === 403) return 'اجازه ثبت این فایل را ندارید.'
  const fields = data?.errors || data
  const reason = fields?.file_path ?? fields?.title ?? fields?.non_field_errors ?? data?.detail
  const message = Array.isArray(reason) ? reason[0] : reason
  if (status === 409 || /duplicate|already exists|تکراری/i.test(message)) return 'این فایل قبلاً ثبت شده است.'
  return status === 400 && typeof message === 'string' ? message : 'ثبت پیش‌نویس انجام نشد.'
}

export default function BatchDrafts({ refresh }) {
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])
  const ready = rows.some(row => !row.error && !row.id && !row.similar)

  async function submit(event, confirmIndex = null) {
    event.preventDefault()
    if ((!ready && confirmIndex === null) || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    let added = 0
    for (const [index, row] of rows.entries()) {
      if (row.error || row.id || (confirmIndex === null ? row.similar : index !== confirmIndex)) continue
      const update = changes => setRows(prev => prev.map((item, i) => index === i ? { ...item, ...changes } : item))
      update({ sending: true, similar: false })
      const body = new FormData()
      body.append('file_path', row.file)
      if (index === confirmIndex) body.append('confirm_similar', 'true')
      body.append('title', row.file.name.replace(/\.[^.]+$/, ''))
      try {
        const { data } = await axiosClient.post('/resources/drafts/', body, {
          signal: controller.signal, inlineForbidden: true, headers: { 'Content-Type': 'multipart/form-data' },
        })
        if (controller.signal.aborted) return
        if (!data?.id) throw new Error('Missing resource ID')
        update({ id: data.id, sending: false })
        added++
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.response?.status === 409 && error.response.data?.code === 'similar_resource') {
          update({ similar: true, sending: false })
          continue
        }
        update({ error: explain(error), sending: false })
        if ([401, 403].includes(error.response?.status)) break
      }
    }
    pending.current = null
    setBusy(false)
    if (added) refresh()
  }

  return <details className="mb-5 rounded-2xl border border-slate-200 dark:border-white/15">
    <summary className="cursor-pointer rounded-2xl px-4 py-3 text-sm font-bold text-indigo-800 dark:text-cyan-200">
      <Files className="mx-1 inline" size={18} /> ثبت گروهی پیش‌نویس‌ها
    </summary>
    <form onSubmit={submit} className="space-y-4 p-4 pt-1 text-sm leading-7">
      <p>هر فایل با نام خودش به‌صورت پیش‌نویس ذخیره می‌شود. قبل از انتشار می‌توانید مشخصات آن را ویرایش کنید.</p>
      <label className="block font-semibold">فایل‌های PDF و EPUB
        <input type="file" multiple accept=".pdf,.epub" disabled={busy}
          className="mt-1 block w-full rounded-xl border border-dashed border-slate-400 p-3 file:me-3 file:rounded-lg file:border-0 file:bg-indigo-100 file:px-3 file:py-2 file:text-indigo-900"
          onChange={event => setRows(Array.from(event.target.files, file => ({ file, error: validateDocumentFile(file) })))} />
      </label>
      {rows.length > 0 && <>
        <ol className="max-h-72 divide-y overflow-auto dark:divide-white/10">
          {rows.map((row, i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
            <span className="min-w-0 break-all">{fa(i + 1)}. <bdi>{row.file.name}</bdi></span>
            {row.similar ? <span className="text-amber-800 dark:text-amber-200">
              عنوان مشابه پیدا شد. <button type="button" className="font-bold underline" disabled={busy}
                onClick={event => submit(event, i)}>تأیید و ثبت این ردیف</button>
            </span> : row.error ? <span className="text-rose-700 dark:text-rose-300">{row.error}</span> : row.id
              ? <Link className="text-emerald-800 underline dark:text-emerald-300" to={`/dashboard/resources/${row.id}/edit`}>ثبت شد · ویرایش</Link>
              : <span>{row.sending ? 'در حال ثبت…' : 'آماده ثبت'}</span>}
          </li>)}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span role="status">{fa(rows.filter(row => row.id).length)} ثبت موفق، {fa(rows.filter(row => row.error).length)} خطا</span>
          <button className="glass-btn-primary" disabled={busy || !ready}><Upload size={16}/>ثبت فایل‌های معتبر</button>
        </div>
      </>}
    </form>
  </details>
}
