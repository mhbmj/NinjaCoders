import { Reader, ZipReader, Uint8ArrayWriter } from '@zip.js/zip.js'
import { createElement } from 'react'

class BookReader extends Reader {
  constructor(source) {
    super()
    this.size = source.size
    this.read = source.read
  }

  readUint8Array(offset, length) {
    return this.read(offset, Math.min(this.size, offset + length))
  }
}

function pathOf(relative, base = '') {
  if (!relative || /^(?:[a-z][\w+.-]*:|[\\/])/i.test(relative)) return null
  const path = base.split('/').slice(0, -1)
  for (const part of decodeURIComponent(relative.split(/[?#]/)[0]).split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!path.length) return null
      path.pop()
    } else path.push(part)
  }
  return path.join('/')
}

function parse(bytes) {
  const text = new TextDecoder().decode(bytes)
  if (/<!ENTITY/i.test(text)) throw new Error('Unsupported XML declaration')
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Invalid XML')
  return doc
}

// Never insert book HTML, attributes, URLs or styles into the application.
const elements = new Set(('article section div header footer p blockquote pre code h1 h2 h3 h4 h5 h6 ' +
  'ul ol li dl dt dd span b i em strong small sub sup br hr figure figcaption table thead tbody tr th td').split(' '))
const discard = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'template'])
const images = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

function chapterContent(body, assets) {
  function render(node, index, depth) {
    if (node.nodeType === 3 || node.nodeType === 4) return node.nodeValue
    if (node.nodeType !== 1 || depth > 80) return null
    const name = node.localName.toLowerCase()
    if (discard.has(name)) return null
    if (name === 'img') {
      const src = assets.get(node.getAttribute('src'))
      const alt = node.getAttribute('alt') || ''
      return src ? createElement('img', { key: index, src, alt }) : alt
    }
    const direction = node.getAttribute('dir')
    const props = { key: index }
    if (['rtl', 'ltr', 'auto'].includes(direction)) props.dir = direction
    else if (['p', 'li', 'blockquote', 'body'].includes(name) || /^h[1-6]$/.test(name)) props.dir = 'auto'
    const tag = elements.has(name) ? name : 'div'
    if (name === 'br' || name === 'hr') return createElement(name, props)
    return createElement(name === 'a' ? 'span' : tag, props,
      Array.from(node.childNodes, (child, i) => render(child, i, depth + 1)))
  }
  return render(body, 0, 0)
}

export async function openEpub(source) {
  const { signal } = source
  const zip = new ZipReader(new BookReader(source), { useWebWorkers: false, checkCrc32: true })
  // Neighbouring chapters can be on screen at the same time.
  const chapters = new Map()
  function release(content) {
    chapters.get(content)?.forEach(url => URL.revokeObjectURL(url))
    chapters.delete(content)
  }
  signal.addEventListener('abort', () => {
    for (const content of chapters.keys()) release(content)
    void zip.close()
  }, { once: true })
  const entries = new Map()
  for await (const entry of zip.getEntriesGenerator({ signal })) {
    if (entries.size >= 10000) throw new Error('Archive too large')
    entries.set(entry.filename, entry)
  }

  async function bytes(path) {
    const entry = entries.get(path)
    if (!entry || entry.directory || entry.encrypted || entry.uncompressedSize > 8 * 1024 * 1024) {
      throw new Error('Invalid book entry')
    }
    const data = await entry.getData(new Uint8ArrayWriter(), { signal })
    signal.throwIfAborted()
    return data
  }

  const container = parse(await bytes('META-INF/container.xml'))
  const opf = container.querySelector('rootfile')?.getAttribute('full-path')
  const book = parse(await bytes(opf))
  const manifest = new Map()
  const imageTypes = new Map()
  let nav
  for (const item of book.querySelectorAll('manifest > item')) {
    const path = pathOf(item.getAttribute('href'), opf)
    if (!path) continue
    const type = item.getAttribute('media-type')
    manifest.set(item.getAttribute('id'), path)
    if (images.has(type)) imageTypes.set(path, type)
    if (item.getAttribute('properties')?.split(/\s+/).includes('nav')) nav = path
  }
  const spine = book.querySelector('spine')
  const sections = Array.from(spine.querySelectorAll('itemref'), item => manifest.get(item.getAttribute('idref')))
  if (!sections.length || sections.some(path => !entries.has(path))) throw new Error('Invalid spine')

  const labels = new Map()
  const toc = nav || manifest.get(spine.getAttribute('toc'))
  if (entries.has(toc)) {
    const doc = parse(await bytes(toc))
    const list = [...doc.querySelectorAll('nav')].find(n => n.getAttribute('epub:type') === 'toc') || doc
    for (const link of list.querySelectorAll(nav ? 'a[href]' : 'navPoint')) {
      const href = nav ? link.getAttribute('href') : link.querySelector('content')?.getAttribute('src')
      const title = nav ? link.textContent : link.querySelector('navLabel')?.textContent
      const path = pathOf(href, toc)
      if (title && !labels.has(path)) labels.set(path, title.trim())
    }
  }

  async function load(index) {
    const path = sections[index]
    const body = parse(await bytes(path)).querySelector('body')
    if (!body) throw new Error('Missing chapter')
    const assets = new Map()
    let remaining = 24 * 1024 * 1024
    try {
      for (const img of body.querySelectorAll('img[src]')) {
        const ref = img.getAttribute('src')
        const file = pathOf(ref, path)
        const type = imageTypes.get(file)
        const length = entries.get(file)?.uncompressedSize
        if (!type || !length || length > remaining || assets.has(ref)) continue
        remaining -= length
        const data = await bytes(file)
        signal.throwIfAborted()
        assets.set(ref, URL.createObjectURL(new Blob([data], { type })))
      }
      const content = chapterContent(body, assets)
      chapters.set(content, assets)
      return content
    } catch (error) {
      assets.forEach(url => URL.revokeObjectURL(url))
      throw error
    }
  }
  return { type: 'epub', count: sections.length, labels: sections.map(path => labels.get(path)), load, release }
}
