import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Minus, Moon, Plus, Sun, TriangleAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { ReaderError, startReading } from '../api/reader'
import { toPersianDigits as fa, toAsciiDigits } from '../utils/digits'
import LoadingDots from '../components/LoadingDots'
import GlassSelect from '../components/GlassSelect'
import './OnlineReader.css'

function PdfPage({ page, zoom, fail }) {
  const box = useRef(null)
  const canvas = useRef(null)
  useEffect(() => {
    const element = canvas.current
    let task
    function paint() {
      task?.cancel()
      const width = Math.min(box.current.clientWidth, 940) * zoom / 100
      if (!width) return
      const base = page.getViewport({ scale: 1 })
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 4096 / width, 4096 * base.width / (width * base.height))
      const viewport = page.getViewport({ scale: width * ratio / base.width })
      // Keep the last complete frame visible while a new zoom level renders.
      const buffer = document.createElement('canvas')
      buffer.width = Math.ceil(viewport.width)
      buffer.height = Math.ceil(viewport.height)
      const render = page.render({ canvas: buffer, viewport })
      task = render
      render.promise.then(() => {
        if (render !== task) return
        element.width = buffer.width
        element.height = buffer.height
        element.style.width = width + 'px'
        element.getContext('2d').drawImage(buffer, 0, 0)
        task = null
      }).catch(error => { if (render === task) fail(error) })
    }
    const observer = new ResizeObserver(paint)
    observer.observe(box.current)
    return () => {
      observer.disconnect()
      task?.cancel()
      task = null
      element.width = element.height = 0
    }
  }, [page, zoom, fail])
  return <div ref={box} className="reader-pdf">
    <canvas ref={canvas} aria-label={`صفحه ${fa(page.pageNumber)}`} />
  </div>
}

function Problem({ error, retry }) {
  const [wait, setWait] = useState(0)
  useEffect(() => {
    if (error.retryAt <= Date.now()) return
    const tick = () => setWait(Math.max(0, Math.ceil((error.retryAt - Date.now()) / 1000)))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [error])
  return <div className="reader-message">
    <TriangleAlert size={32} aria-hidden="true" />
    <p role="alert">{error.message}</p>
    <button className="glass-btn-primary" disabled={wait > 0} onClick={retry}>
      {wait ? `تلاش مجدد تا ${fa(wait)} ثانیه دیگر` : 'باز کردن دوباره'}
    </button>
  </div>
}

function ReaderSession({ id, title }) {
  const { isDark, toggleTheme } = useTheme()
  const [attempt, setAttempt] = useState(0)
  const [book, setBook] = useState(null)
  const [page, setPage] = useState(null)
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(100)
  const [error, setError] = useState(null)
  const viewport = useRef(null)
  const pdf = book?.type === 'pdf'
  const unit = pdf ? 'صفحه' : 'بخش'
  const count = book?.count ?? 0

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let expiry
    function fail(reason) {
      if (signal.aborted) return
      controller.abort()
      clearTimeout(expiry)
      setBook(null)
      setPage(null)
      setError(reason instanceof ReaderError ? reason : new ReaderError('فایل کتاب خراب یا ناخواناست.'))
    }
    function onStorage(event) {
      if (!event.key || event.key === 'user_info' || (event.key === 'access_token' && !event.newValue)) {
        fail(new ReaderError('نشست کاربری تغییر کرد. دوباره وارد شوید.'))
      }
    }
    async function open() {
      const source = await startReading(id, signal)
      expiry = setTimeout(() => fail(new ReaderError('زمان مطالعه به پایان رسید. کتاب را دوباره باز کنید.')), source.expiresIn * 1000)
      const decoder = source.type === 'pdf' ? await import('../reader/pdf') : await import('../reader/epub')
      signal.throwIfAborted()
      const document = source.type === 'pdf' ? await decoder.openPdf(source, fail) : await decoder.openEpub(source)
      if (!signal.aborted) setBook({ ...document, source, fail })
    }
    window.addEventListener('storage', onStorage)
    // StrictMode immediately cancels its first mount.
    queueMicrotask(() => { if (!signal.aborted) open().catch(fail) })
    return () => {
      controller.abort()
      clearTimeout(expiry)
      window.removeEventListener('storage', onStorage)
    }
  }, [id, attempt])

  useEffect(() => {
    if (!book) return
    let active = true
    book.load(index).then(content => {
      if (active && !book.source.signal.aborted) {
        viewport.current.scrollTop = 0
        viewport.current.scrollLeft = 0
        setPage(content)
      }
    }).catch(book.fail)
    return () => { active = false }
  }, [book, index])

  const move = useCallback(async target => {
    if (!page || !Number.isInteger(target) || target < 0 || target >= count || target === index) return
    setPage(null)
    try {
      // A cached PDF page may require no range request of its own.
      await book.source.read(0, 1)
      setIndex(target)
    } catch (reason) { book.fail(reason) }
  }, [book, count, index, page])

  const adjust = useCallback(delta => setZoom(value => Math.min(pdf ? 250 : 180, Math.max(70, value + delta))), [pdf])
  useEffect(() => {
    function keydown(event) {
      if (!page || event.ctrlKey || event.metaKey || event.altKey || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return
      const actions = {
        ArrowLeft: () => move(index + 1), ArrowRight: () => move(index - 1),
        '+': () => adjust(10), '-': () => adjust(-10),
      }
      if (Object.hasOwn(actions, event.key)) {
        event.preventDefault()
        actions[event.key]()
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [page, move, index, adjust])

  function retry() {
    setError(null)
    setIndex(0)
    setAttempt(n => n + 1)
  }

  return <section className="reader" dir="rtl" aria-label="کتاب‌خوان">
    <header className="reader-head">
      <Link to={`/resources/${id}`} aria-label="بازگشت به جزئیات منبع" title="بازگشت به جزئیات منبع">
        <ArrowRight size={20} /><span className="hidden sm:inline">جزئیات کتاب</span>
      </Link>
      <h1 className="truncate" dir="auto">{title || 'مطالعه آنلاین'}</h1>
      {book && !pdf && <div className="reader-chapters">
        <GlassSelect id="reader-chapter" aria-label="فهرست فصل‌ها" value={index} disabled={!page}
          searchable={false} onSelect={key => move(Number(key))}
          options={book.labels.map((label, i) => ({ value: i, label: fa(i + 1) + '. ' + (label || 'بخش ' + fa(i + 1)) }))} />
      </div>}
      <div className="reader-tools">
        {book && <span className="reader-format">{book.type.toUpperCase()}</span>}
        <button onClick={toggleTheme} aria-label={isDark ? 'تم روشن' : 'تم تاریک'}>
          {isDark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>
    </header>
    <div className="reader-scroll" ref={viewport} tabIndex={0} role="region" aria-label="محتوای کتاب" aria-busy={!page && !error}>
      {error ? <Problem error={error} retry={retry} /> : !page
        ? <div className="reader-message"><BookOpen size={36} /><LoadingDots label="در حال دریافت کتاب…" /></div>
        : pdf ? <PdfPage page={page} zoom={zoom} fail={book.fail} />
          : <article className="reader-chapter" style={{ fontSize: zoom * 0.19 + 'px' }}>{page}</article>}
    </div>
    {book && <footer className="reader-foot">
      <div className="reader-progress"><div style={{ width: (index + 1) / count * 100 + '%' }} /></div>
      <div className="reader-tools">
        <button disabled={!page || index === 0} onClick={() => move(index - 1)} aria-label={unit + ' قبلی'} title="قبلی (→)"><ChevronRight /></button>
        {pdf ? <form onSubmit={event => {
          event.preventDefault()
          const input = event.currentTarget.elements.page
          move(Number(toAsciiDigits(input.value)) - 1)
          input.value = fa(index + 1)
        }}>
          <label>صفحه <input name="page" key={index} inputMode="numeric" disabled={!page} defaultValue={fa(index + 1)}
            onFocus={event => event.target.select()} onBlur={event => { event.target.value = fa(index + 1) }} /></label>
          <span> از {fa(count)}</span>
        </form> : <span aria-live="polite">{unit} {fa(index + 1)} از {fa(count)}</span>}
        <button disabled={!page || index + 1 >= count} onClick={() => move(index + 1)} aria-label={unit + ' بعدی'} title="بعدی (←)"><ChevronLeft /></button>
      </div>
      {pdf && <span className="sr-only" aria-live="polite">{unit} {fa(index + 1)} از {fa(count)}</span>}
      <div className="reader-tools">
        <button disabled={zoom <= 70} onClick={() => adjust(-10)} aria-label={pdf ? 'کوچک‌نمایی' : 'کاهش اندازه متن'}><Minus size={18} /></button>
        <button className="reader-scale" onClick={() => setZoom(100)} aria-label="بازنشانی اندازه" title="اندازه اصلی">{fa(zoom)}٪</button>
        <button disabled={zoom >= (pdf ? 250 : 180)} onClick={() => adjust(10)} aria-label={pdf ? 'بزرگ‌نمایی' : 'افزایش اندازه متن'}><Plus size={18} /></button>
      </div>
    </footer>}
  </section>
}

export default function OnlineReader() {
  const { id } = useParams()
  const { user } = useAuth()
  const { state } = useLocation()
  return <ReaderSession id={id} title={state?.title} key={`${id}:${user?.id}`} />
}
