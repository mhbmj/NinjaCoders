import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import Catalog from '../pages/Catalog'
import ResourceDetail from '../pages/ResourceDetail'
import axiosClient from '../api/axiosClient'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLibrarian: false }) }))
vi.mock('../api/axiosClient', () => ({ default: { get: vi.fn() } }))

const book = { id: 8, title: 'کیمیاگر', language: 'fa', file_type: 'pdf', category: 3 }
const lookups = {
  '/categories/': [{ id: 3, name: 'ادبیات' }],
  '/tags/': [{ id: 5, name: 'سفر' }],
  '/collections/': [{ id: 6, title: 'رمان‌ها' }],
}
function openCatalog(url = '/resources', list = () => ({ results: [book], count: 2, next: '?page=2' })) {
  axiosClient.get.mockImplementation(async (path, config) => {
    if (path === '/resources/') return { data: list(config.params) }
    if (path === '/resources/8/') return { data: { ...book, description: 'شرح کتاب' } }
    return { data: lookups[path] }
  })
  render(<MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/resources" element={<Catalog />} />
    <Route path="/resources/:id" element={<ResourceDetail />} />
  </Routes></MemoryRouter>)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const click = name => fireEvent.click(screen.getByRole('button', { name }))
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const lastRequest = () => axiosClient.get.mock.calls.filter(([url]) => url === '/resources/').at(-1)[1].params

it('searches after one Persian character and restores the filtered list on clear', async () => {
  openCatalog('/resources?language=fa&page=2', ({ search }) => ({
    results: [{ ...book, title: search === 'س' ? 'سمفونی' : 'کیمیاگر' }],
  }))
  await screen.findByText('کیمیاگر')
  const input = screen.getByLabelText('جست‌وجو در منابع')
  input.focus()
  change('جست‌وجو در منابع', 'س')
  expect(await screen.findByText('سمفونی')).toBeVisible()
  expect(input).toHaveFocus()
  expect(lastRequest()).toEqual({ search: 'س', page: 1, language: 'fa' })
  change('جست‌وجو در منابع', '')
  expect(await screen.findByText('کیمیاگر')).toBeVisible()
  expect(lastRequest()).toEqual({ search: '', page: 1, language: 'fa' })
})

it('combines rapid keystrokes without clearing pending filter choices', async () => {
  openCatalog()
  await screen.findByText('کیمیاگر')
  click('جست‌وجوی پیشرفته')
  change('زبان', 'fa')
  change('جست‌وجو در منابع', 'س')
  change('جست‌وجو در منابع', 'سر')
  change('جست‌وجو در منابع', 'سرو')
  await waitFor(() => expect(lastRequest().search).toBe('سرو'))
  expect(axiosClient.get.mock.calls.filter(([url]) => url === '/resources/')).toHaveLength(2)
  expect(screen.getByLabelText('زبان')).toHaveValue('fa')
})

it('combines filters with the query, paginates and restores them on return from details', async () => {
  openCatalog('/resources?page=3')
  click('جست‌وجوی پیشرفته')
  await screen.findByRole('option', { name: 'ادبیات' })
  change('جست‌وجو در منابع', '  کتاب  ')
  change('دسته‌بندی', '3')
  change('برچسب', '5')
  change('مجموعه', '6')
  change('زبان', 'fa')
  change('قالب فایل', 'pdf')
  change('نوع دسترسی', 'public')
  change('از سال', '۱۴۰۰')
  change('تا سال', '١٤٠۵')
  change('مرتب‌سازی', 'title')
  click('اعمال فیلترها')
  await screen.findByText('کیمیاگر')
  const expected = { search: 'کتاب', page: 1, category: '3', tag: '5', collection: '6',
    language: 'fa', file_type: 'pdf', access_policy: 'public', year_from: '1400',
    year_to: '1405', calendar_type: 'jalali', sort: 'title' }
  expect(lastRequest()).toEqual(expected)
  click('بعدی')
  fireEvent.click(await screen.findByText('کیمیاگر'))
  await screen.findByText('شرح کتاب')
  fireEvent.click(screen.getByRole('link', { name: 'بازگشت به کاتالوگ' }))
  await screen.findByText('کیمیاگر')
  expect(lastRequest()).toEqual({ ...expected, page: 2 })
  click('حذف زبان فارسی')
  await screen.findByText('کیمیاگر')
  expect(lastRequest()).toMatchObject({ page: 1, category: '3', file_type: 'pdf' })
  expect(lastRequest()).not.toHaveProperty('language')
  click('پاک کردن فیلترها')
  await screen.findByText('کیمیاگر')
  expect(lastRequest()).toEqual({ page: 1, search: 'کتاب' })
})

it('rejects reversed dates and accepts a corrected Gregorian range', async () => {
  openCatalog()
  click('جست‌وجوی پیشرفته')
  change('نوع تقویم', 'gregorian')
  change('از سال', '2022')
  change('تا سال', '2020')
  click('اعمال فیلترها')
  expect(screen.getByRole('alert')).toHaveTextContent('سال شروع')
  expect(lastRequest()).not.toHaveProperty('year_from')
  change('تا سال', '2026')
  click('اعمال فیلترها')
  await waitFor(() => expect(lastRequest()).toMatchObject({ calendar_type: 'gregorian', year_to: '2026' }))
})

it('dismisses uncommitted changes in the mobile drawer and closes it on apply', async () => {
  // JSDOM lacks native modal dialog methods.
  const prototype = HTMLDialogElement.prototype
  const showModal = prototype.showModal
  const close = prototype.close
  prototype.showModal = function () { this.open = true }
  prototype.close = function () { this.open = false }
  onTestFinished(() => {
    prototype.showModal = showModal
    prototype.close = close
  })
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  openCatalog()
  click('جست‌وجوی پیشرفته')
  expect(screen.getByRole('dialog')).toBeVisible()
  change('زبان', 'en')
  click('بستن فیلترها')
  click('جست‌وجوی پیشرفته')
  expect(screen.getByLabelText('زبان')).toHaveValue('')
  change('زبان', 'fa')
  click('اعمال فیلترها')
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(lastRequest()).toMatchObject({ language: 'fa' }))
  expect(document.body.style.overflow).toBe('')
})

it('filters all pages of the development API before counting results', async () => {
  openCatalog('/resources?language=fa', ({ page }) => page === 1
    ? { results: [{ ...book, id: 7, file_hash: 'a', language: 'en', title: 'دیگر' }], count: 2, next: '?page=2' }
    : { results: [{ ...book, file_hash: 'b' }], count: 2, next: null })
  expect(await screen.findByText('کیمیاگر')).toBeVisible()
  expect(screen.queryByText('دیگر')).toBeNull()
  expect(screen.getByText('۱ عنوان')).toBeVisible()
})

it('avoids presenting unfiltered resources as matching a year when the calendar is missing', async () => {
  openCatalog('/resources?year_from=1400&calendar_type=jalali', () => ({
    results: [{ ...book, file_hash: 'a', publication_year: 2020 }], count: 1,
  }))
  expect(await screen.findByText(/سرور هنوز از این ترکیب/)).toBeVisible()
  expect(screen.queryByText('کیمیاگر')).toBeNull()
  click('حذف از سال ۱۴۰۰ شمسی')
  expect(await screen.findByText('کیمیاگر')).toBeVisible()
  expect(lastRequest()).not.toHaveProperty('calendar_type')
})
