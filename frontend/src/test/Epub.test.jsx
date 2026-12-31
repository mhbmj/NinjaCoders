import { it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ZipWriter, TextReader, Uint8ArrayWriter } from '@zip.js/zip.js'
import { openEpub } from '../reader/epub'

it('resolves spine idrefs, chapter labels and mixed directions without adopting unsafe markup', async () => {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { level: 0, useWebWorkers: false })
  const add = (name, value) => zip.add(name, new TextReader(value))
  await add('META-INF/container.xml', '<container><rootfile full-path="Book/content.opf"/></container>')
  await add('Book/content.opf', `<package><manifest>
    <item id="toc" properties="nav" href="toc.xhtml" />
    <item id="first" href="one.xhtml" />
    </manifest><spine><itemref idref="first" /></spine></package>`)
  await add('Book/toc.xhtml', '<html><nav><a href="one.xhtml#intro">مقدمه</a></nav></html>')
  await add('Book/one.xhtml', `<html><body onload="bad()">
    <script>bad()</script><iframe src="https://invalid.example"/><style>body{display:none}</style>
    <img src="https://invalid.example/test" onerror="bad()" />
    <p dir="rtl">سلام</p><p dir="ltr">Hello</p><a href="javascript:bad()">پیوند</a>
    </body></html>`)
  const bytes = await zip.close()
  const controller = new AbortController()
  const book = await openEpub({ size: bytes.length, signal: controller.signal, read: async (a, b) => bytes.slice(a, b) })
  expect(book.labels).toEqual(['مقدمه'])
  const { container } = render(await book.load(0))
  expect(screen.getByText('سلام')).toHaveAttribute('dir', 'rtl')
  expect(screen.getByText('Hello')).toHaveAttribute('dir', 'ltr')
  expect(container.querySelector('script,style,iframe,img,a,[onload],[onerror]')).toBeNull()
  controller.abort()
})

it('keeps neighbouring chapter images alive until their own chapter leaves the reader', async () => {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { level: 0, useWebWorkers: false })
  const add = (name, value) => zip.add(name, new TextReader(value))
  await add('META-INF/container.xml', '<container><rootfile full-path="book.opf"/></container>')
  await add('book.opf', `<package><manifest>
    <item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/>
    <item id="picture" href="cover.png" media-type="image/png"/>
    </manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>`)
  await add('a.xhtml', '<html><body><img src="cover.png" alt="first"/></body></html>')
  await add('b.xhtml', '<html><body><img src="cover.png" alt="second"/></body></html>')
  await add('cover.png', 'image')
  const bytes = await zip.close()
  const controller = new AbortController()
  const revoke = vi.fn()
  const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second')
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = create
    static revokeObjectURL = revoke
  })
  try {
    const book = await openEpub({ size: bytes.length, signal: controller.signal, read: async (a, b) => bytes.slice(a, b) })
    const first = await book.load(0)
    await book.load(1)
    expect(revoke).not.toHaveBeenCalled()
    book.release(first)
    expect(revoke.mock.calls).toEqual([['blob:first']])
    controller.abort()
    expect(revoke.mock.calls).toEqual([['blob:first'], ['blob:second']])
  } finally {
    controller.abort()
    vi.unstubAllGlobals()
  }
})
