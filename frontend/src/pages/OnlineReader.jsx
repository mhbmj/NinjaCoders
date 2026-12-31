import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Maximize, Minimize, Minus, Moon, Plus, Sun, TriangleAlert } from 'lucide-react'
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
  useLayoutEffect(() => {
    const element = canvas.current
    const container = box.current
    let task, lastWidth
    function paint() {
      const width = Math.min(container.clientWidth, 940) * zoom / 100
      if (!width || width === lastWidth) return
      lastWidth = width
      task?.cancel()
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
        element.getContext('2d').drawImage(buffer, 0, 0)
        task = null
      }).catch(error => { if (render === task) fail(error) })
    }
    const observer = new ResizeObserver(paint)
    observer.observe(container)
    return () => {
      observer.disconnect()
      task?.cancel()
      task = null
      element.width = element.height = 0
    }
  }, [page, zoom, fail])
  const { width, height } = page.getViewport({ scale: 1 })
  const size = { '--page-width': `min(${zoom}%, ${940 * zoom / 100}px)`, '--page-ratio': `${width} / ${height}` }
  return <div ref={box} className="reader-pdf" style={size}>
    <canvas ref={canvas} aria-label={`صفحه ${fa(page.pageNumber)}`} />
  </div>
}

function ReaderPage({ book, number, current, zoom, viewport, align }) {
  const box = useRef(null)
  const [prefetch, setPrefetch] = useState(false)
  const [content, setContent] = useState(null)
  const requested = current || prefetch || content !== null

  useLayoutEffect(() => {
    // Replace the placeholder above the reader without exposing an intermediate scroll position.
    if (content) align.current?.()
  }, [align, content])

  useEffect(() => {
    if (requested || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setPrefetch(true)
    }, { root: viewport.current, rootMargin: '360px 0px' })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [requested, viewport])

  useEffect(() => {
    if (!requested) return
    let disposed = false
    let loaded
    async function load() {
      // PDF.js can render an adjacent page entirely from its own cache.
      if (prefetch && book.type === 'pdf') await book.source.read(0, 1)
      if (disposed) return
      const result = await book.load(number)
      if (disposed || book.source.signal.aborted) book.release?.(result)
      else {
        loaded = result
        setContent(result)
      }
    }
    load().catch(book.fail)
    return () => {
      disposed = true
      if (loaded) book.release?.(loaded)
    }
  }, [book, requested, prefetch, number])

  const pdf = book.type === 'pdf'
  return <div ref={box} data-page={number} className="reader-page" aria-busy={!content}
    aria-current={current ? 'page' : undefined}>
    {!content ? <div className="reader-message"><LoadingDots label={pdf ? 'در حال دریافت صفحه…' : 'در حال دریافت بخش…'} /></div>
      : pdf ? <PdfPage page={content} zoom={zoom} fail={book.fail} />
        : <article className="reader-chapter" aria-label={'بخش ' + fa(number + 1)} style={{ fontSize: zoom * 0.19 + 'px' }}>{content}</article>}
  </div>
}

function useFullscreen(reader, viewport) {
  const [fullscreen, setFullscreen] = useState(false)
  const toggle = useCallback(() => {
    if (fullscreen) {
      if (document.fullscreenElement === reader.current) document.exitFullscreen().catch(() => setFullscreen(false))
      else setFullscreen(false)
    } else {
      // Keep the distraction-free layout on mobile browsers without native fullscreen.
      setFullscreen(true)
      reader.current.requestFullscreen?.().catch(() => {})
    }
    viewport.current.focus({ preventScroll: true })
  }, [fullscreen, reader, viewport])

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === reader.current)
    const escape = event => {
      if (event.key === 'Escape' && fullscreen && !document.fullscreenElement) toggle()
    }
    document.addEventListener('fullscreenchange', sync)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      window.removeEventListener('keydown', escape)
    }
  }, [fullscreen, reader, toggle])
  return [fullscreen, toggle]
}

function ExitFullscreen({ viewport, onExit }) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const area = viewport.current
    let timer
    function reveal() {
      setVisible(true)
      clearTimeout(timer)
      timer = setTimeout(() => setVisible(false), 2500)
    }
    reveal()
    area.addEventListener('pointermove', reveal)
    area.addEventListener('pointerdown', reveal)
    return () => {
      clearTimeout(timer)
      area.removeEventListener('pointermove', reveal)
      area.removeEventListener('pointerdown', reveal)
    }
  }, [viewport])

  return <button className="reader-exit" data-visible={visible} onClick={onExit}
    aria-label="خروج از تمام‌صفحه" title="خروج از تمام‌صفحه">
    <Minimize size={20} />
  </button>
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

function ReaderSession({ id, title, libraryQuery, favoritesQuery }) {
  const { isDark, toggleTheme } = useTheme()
  const [attempt, setAttempt] = useState(0)
  const [book, setBook] = useState(null)
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(100)
  const [error, setError] = useState(null)
  const viewport = useRef(null)
  const reader = useRef(null)
  const [fullscreen, toggleFullscreen] = useFullscreen(reader, viewport)
  const screenOffset = useRef(null)
  const align = useRef(null)
  const jumping = useRef(false)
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

  // Keep the same point on the visible page when a previous page loads or is removed.
  useLayoutEffect(() => {
    if (!book) return
    const scroller = viewport.current
    const current = scroller.querySelector('[aria-current="page"]')
    const padding = parseFloat(getComputedStyle(scroller).paddingTop) || 0
    // Removing a page can clamp scrollTop before layout effects run.
    let top = current.offsetTop
    scroller.scrollTop = top - (screenOffset.current ?? padding)
    if (screenOffset.current === null) scroller.scrollLeft = 0
    jumping.current = false
    align.current = () => {
      const nextTop = current.offsetTop
      if (nextTop !== top) scroller.scrollTop += nextTop - top
      top = nextTop
    }
    const observer = window.ResizeObserver && new ResizeObserver(align.current)
    for (const child of scroller.children) observer?.observe(child)
    return () => {
      align.current = null
      observer?.disconnect()
    }
  }, [book, index])

  function trackScroll(event) {
    const scroller = event.currentTarget
    if (!book || jumping.current || !scroller.clientHeight) return
    const line = scroller.scrollTop + scroller.clientHeight * 0.35
    const visible = Array.from(scroller.children).reverse().find(item => item.offsetTop <= line)
    if (!visible || Number(visible.dataset.page) === index) return
    screenOffset.current = visible.offsetTop - scroller.scrollTop
    setIndex(Number(visible.dataset.page))
    // Cached pages still need a live authorization check on every transition.
    book.source.read(0, 1).catch(book.fail)
  }

  const move = useCallback(async target => {
    if (!book || jumping.current || !Number.isInteger(target) || target < 0 || target >= count || target === index) return
    jumping.current = true
    try {
      await book.source.read(0, 1)
      if (book.source.signal.aborted) return
      screenOffset.current = null
      setIndex(target)
    } catch (reason) { book.fail(reason) }
  }, [book, count, index])

  const pages = []
  for (let i = Math.max(0, index - 1); i <= Math.min(count - 1, index + 2); i++) {
    pages.push(<ReaderPage key={i} book={book} number={i} current={i === index}
      zoom={zoom} viewport={viewport} align={align} />)
  }

  const adjust = useCallback(delta => setZoom(value => Math.min(pdf ? 250 : 180, Math.max(70, value + delta))), [pdf])
  useEffect(() => {
    function keydown(event) {
      if (!book || event.ctrlKey || event.metaKey || event.altKey || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return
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
  }, [book, move, index, adjust])

  function retry() {
    screenOffset.current = null
    jumping.current = false
    setError(null)
    setIndex(0)
    setAttempt(n => n + 1)
  }

  return <section ref={reader} className={'reader' + (fullscreen ? ' reader-fullscreen' : '')} dir="rtl" aria-label="کتاب‌خوان">
    {fullscreen && <ExitFullscreen viewport={viewport} onExit={toggleFullscreen} />}
    <header className="reader-head">
      <Link to={`/resources/${id}`} state={{ libraryQuery, favoritesQuery }} aria-label="بازگشت به جزئیات منبع" title="بازگشت به جزئیات منبع">
        <ArrowRight size={20} /><span className="hidden sm:inline">جزئیات کتاب</span>
      </Link>
      <h1 className="truncate" dir="auto">{title || 'مطالعه آنلاین'}</h1>
      {book && !pdf && <div className="reader-chapters">
        <GlassSelect id="reader-chapter" aria-label="فهرست فصل‌ها" value={index}
          searchable={false} onSelect={key => move(Number(key))}
          options={book.labels.map((label, i) => ({ value: i, label: fa(i + 1) + '. ' + (label || 'بخش ' + fa(i + 1)) }))} />
      </div>}
      <div className="reader-tools">
        {book && <span className="reader-format">{book.type.toUpperCase()}</span>}
        <button onClick={toggleFullscreen} aria-label="تمام‌صفحه" title="تمام‌صفحه"><Maximize size={19} /></button>
        <button onClick={toggleTheme} aria-label={isDark ? 'تم روشن' : 'تم تاریک'}>
          {isDark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>
    </header>
    <div className="reader-scroll" ref={viewport} onScroll={trackScroll} tabIndex={0} role="region" aria-label="محتوای کتاب" aria-busy={!book && !error}>
      {error ? <Problem error={error} retry={retry} /> : book ? pages
        : <div className="reader-message"><BookOpen size={36} /><LoadingDots label="در حال دریافت کتاب…" /></div>}
    </div>
    {book && <footer className="reader-foot">
      <div className="reader-progress"><div style={{ width: (index + 1) / count * 100 + '%' }} /></div>
      <div className="reader-tools">
        <button disabled={index === 0} onClick={() => move(index - 1)} aria-label={unit + ' قبلی'} title="قبلی (→)"><ChevronRight /></button>
        {pdf ? <form onSubmit={event => {
          event.preventDefault()
          const input = event.currentTarget.elements.page
          move(Number(toAsciiDigits(input.value)) - 1)
          input.value = fa(index + 1)
        }}>
          <label>صفحه <input name="page" key={index} inputMode="numeric" defaultValue={fa(index + 1)}
            onFocus={event => event.target.select()} onBlur={event => { event.target.value = fa(index + 1) }} /></label>
          <span> از {fa(count)}</span>
        </form> : <span aria-live="polite">{unit} {fa(index + 1)} از {fa(count)}</span>}
        <button disabled={index + 1 >= count} onClick={() => move(index + 1)} aria-label={unit + ' بعدی'} title="بعدی (←)"><ChevronLeft /></button>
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
  return <ReaderSession id={id} title={state?.title} libraryQuery={state?.libraryQuery}
    favoritesQuery={state?.favoritesQuery} key={`${id}:${user?.id}`} />
}
