import React, { useState, useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import axiosClient from '../api/axiosClient'

export default function ResourceDetail() {
  const catalogQuery = useLocation().state?.catalogQuery
  const { id } = useParams()
  const [resource, setResource] = useState(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setResource(null)
    setMessage('')
    axiosClient.get(`/resources/${id}/`, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResource(data)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setMessage(error.response?.status === 404 ? 'منبع پیدا نشد.' : 'دریافت مشخصات منبع ممکن نشد.')
        }
      })
    return () => controller.abort()
  }, [id])

  return (
    <article className="glass-card mx-auto max-w-3xl p-8 space-y-5">
      <Link to={{ pathname: '/', search: catalogQuery || '' }} className="text-blue-600 dark:text-cyan-300">بازگشت به کاتالوگ</Link>
      {message ? <p role="alert">{message}</p> : resource ? (
        <>
          <h1 className="text-2xl font-bold">{resource.title}</h1>
          {resource.cover_image && <img src={resource.cover_image} alt="جلد منبع" className="max-h-72 rounded-xl" />}
          <dl className="grid grid-cols-2 gap-3">
            <dt>نویسندگان</dt><dd>{resource.authors?.map(author => author?.name).filter(Boolean).join('، ') || 'نامشخص'}</dd>
            <dt>سال انتشار</dt><dd>{resource.publication_year || 'نامشخص'}</dd>
            <dt>زبان</dt><dd>{resource.language || 'نامشخص'}</dd>
            <dt>قالب فایل</dt><dd>{resource.file_type?.toUpperCase() || 'نامشخص'}</dd>
            {resource.isbn && <><dt>شابک</dt><dd>{resource.isbn}</dd></>}
          </dl>
          {resource.description && <p className="whitespace-pre-line">{resource.description}</p>}
        </>
      ) : <p role="status">در حال دریافت مشخصات…</p>}
    </article>
  )
}
