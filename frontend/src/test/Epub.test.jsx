import { it, expect } from 'vitest'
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
