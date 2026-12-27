import React from 'react'
import axios from 'axios'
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
const choose = (label, option) => {
  click(label)
  fireEvent.click(screen.getByRole(['مرتب‌سازی', 'سال انتشار'].includes(label) ? 'radio' : 'checkbox', { name: option }))
}
const lastRequest = () => axiosClient.get.mock.calls.filter(([url]) => url === '/resources/').at(-1)[1].params

function openDesktopCatalog(url) {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  openCatalog(url)
  expect(screen.getByRole('complementary', { name: 'جست‌وجوی پیشرفته' })).toBeVisible()
  expect(screen.queryByRole('dialog')).toBeNull()
}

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
  expect(lastRequest()).toEqual({ search: 'س', page: 1, language: ['fa'] })
  change('جست‌وجو در منابع', '')
  expect(await screen.findByText('کیمیاگر')).toBeVisible()
  expect(lastRequest()).toEqual({ search: '', page: 1, language: ['fa'] })
})

it('combines rapid keystrokes while preserving instant filter choices', async () => {
  openDesktopCatalog()
  await screen.findByText('کیمیاگر')
  choose('زبان', 'فارسی')
  change('جست‌وجو در منابع', 'س')
  change('جست‌وجو در منابع', 'سر')
  change('جست‌وجو در منابع', 'سرو')
  await waitFor(() => expect(lastRequest().search).toBe('سرو'))
  expect(axiosClient.get.mock.calls.filter(([url]) => url === '/resources/')).toHaveLength(3)
  expect(screen.getByRole('checkbox', { name: 'فارسی' })).toBeChecked()
})

it('combines filters with the query, paginates and restores them on return from details', async () => {
  openDesktopCatalog('/resources?page=3')
  click('دسته‌بندی')
  fireEvent.click(await screen.findByRole('checkbox', { name: 'ادبیات' }))
  change('جست‌وجو در منابع', '  کتاب  ')
  choose('برچسب', 'سفر')
  choose('مجموعه', 'رمان‌ها')
  choose('زبان', 'فارسی')
  choose('قالب فایل', 'PDF')
  choose('نوع دسترسی', 'عمومی')
  click('سال انتشار')
  change('از سال', '۱۴۰۰')
  change('تا سال', '١٤٠۵')
  choose('مرتب‌سازی', 'عنوان')
  await screen.findByText('کیمیاگر')
  const expected = { search: 'کتاب', page: 1, category: ['3'], tag: ['5'], collection: ['6'],
    language: ['fa'], file_type: ['pdf'], access_policy: ['public'], year_from: '1400',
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
  expect(lastRequest()).toMatchObject({ page: 1, category: ['3'], file_type: ['pdf'] })
  expect(lastRequest()).not.toHaveProperty('language')
  click('پاک کردن فیلترها')
  await screen.findByText('کیمیاگر')
  click('دسته‌بندی')
  expect(screen.getByRole('checkbox', { name: 'ادبیات' })).not.toBeChecked()
  expect(lastRequest()).toEqual({ page: 1, search: 'کتاب' })
})

it('rejects reversed dates and accepts a corrected Gregorian range', async () => {
  openDesktopCatalog()
  choose('سال انتشار', 'میلادی')
  change('از سال', '۲۰')
  expect(lastRequest()).not.toHaveProperty('year_from')
  change('از سال', '2022')
  change('تا سال', '2020')
  expect(screen.getByRole('alert')).toHaveTextContent('سال شروع')
  expect(lastRequest()).toMatchObject({ year_from: '2022' })
  expect(lastRequest()).not.toHaveProperty('year_to')
  change('تا سال', '2026')
  await waitFor(() => expect(lastRequest()).toMatchObject({ calendar_type: 'gregorian', year_to: '2026' }))
})

it('applies mobile filters immediately and keeps the sheet open until dismissed', async () => {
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
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  openCatalog()
  click(/^فیلترها/)
  expect(screen.getByRole('dialog')).toBeVisible()
  choose('زبان', 'انگلیسی')
  await waitFor(() => expect(lastRequest()).toMatchObject({ language: ['en'] }))
  click('قالب فایل')
  expect(screen.queryByRole('checkbox', { name: 'انگلیسی' })).toBeNull()
  click('زبان')
  expect(screen.getByRole('checkbox', { name: 'انگلیسی' })).toBeChecked()
  click('بستن فیلترها')
  click(/^فیلترها/)
  click('زبان')
  expect(screen.getByRole('checkbox', { name: 'انگلیسی' })).toBeChecked()
  fireEvent.click(screen.getByRole('checkbox', { name: 'فارسی' }))
  await waitFor(() => expect(lastRequest()).toMatchObject({ language: ['en', 'fa'] }))
  click('نمایش نتایج')
  expect(screen.getByRole('button', { name: /فیلترها.*۲/ })).toHaveFocus()
  expect(screen.queryByRole('dialog')).toBeNull()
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

it('updates results instantly without collapsing the desktop filter or losing focus', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  openCatalog('/resources?page=2', ({ language }) => ({ results: language ? [] : [book] }))
  await screen.findByText('کیمیاگر')
  expect(screen.queryByText('اعمال فیلترها')).toBeNull()
  click('زبان')
  const checkbox = screen.getByRole('checkbox', { name: 'انگلیسی' })
  checkbox.focus()
  fireEvent.click(checkbox)
  await waitFor(() => expect(lastRequest()).toMatchObject({ language: ['en'], page: 1 }))
  expect(screen.queryByText('کیمیاگر')).toBeNull()
  expect(checkbox).toHaveFocus()
  fireEvent.click(checkbox)
  expect(await screen.findByText('کیمیاگر')).toBeVisible()
})

it('sends repeated keys without brackets, preserves both values on navigation and removes one chip', async () => {
  openDesktopCatalog('/resources?page=3&language=en&language=en')
  await screen.findByText('کیمیاگر')
  choose('زبان', 'عربی')
  expect(screen.getByRole('button', { name: 'زبان' })).toHaveTextContent('۲ انتخاب')
  choose('قالب فایل', 'PDF')
  await screen.findByText('کیمیاگر')
  const config = axiosClient.get.mock.calls.filter(([url]) => url === '/resources/').at(-1)[1]
  const url = new URL(axios.getUri({ ...config, url: 'https://example.test/resources/' }))
  expect(url.searchParams.getAll('language')).toEqual(['en', 'ar'])
  expect(url.searchParams.getAll('file_type')).toEqual(['pdf'])
  expect(url.searchParams.get('page')).toBe('1')
  click('بعدی')
  fireEvent.click(await screen.findByText('کیمیاگر'))
  fireEvent.click(await screen.findByRole('link', { name: 'بازگشت به کاتالوگ' }))
  await screen.findByText('کیمیاگر')
  expect(lastRequest()).toMatchObject({ language: ['en', 'ar'], file_type: ['pdf'], page: 2 })
  click('حذف زبان انگلیسی')
  await screen.findByText('کیمیاگر')
  expect(lastRequest()).toMatchObject({ language: ['ar'], file_type: ['pdf'], page: 1 })
  click('زبان')
  expect(screen.getByRole('checkbox', { name: 'عربی' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'انگلیسی' })).not.toBeChecked()
})

it('matches either language and requires PDF on the development API', async () => {
  const results = ['en', 'ar', 'fa', 'en'].map((language, id) => ({
    ...book, id: id + 1, title: 'اثر ' + id, language, file_type: id === 3 ? 'epub' : 'pdf', file_hash: String(id),
  }))
  openCatalog('/resources?language=en&language=ar&file_type=pdf', () => ({ results, count: 4 }))
  expect(await screen.findByText('۲ عنوان')).toBeVisible()
  expect(screen.getByText('اثر 0')).toBeVisible()
  expect(screen.getByText('اثر 1')).toBeVisible()
  expect(screen.queryByText('اثر 2')).toBeNull()
  expect(screen.queryByText('اثر 3')).toBeNull()
})

it('keeps multi-select choices for all six groups during live search and clears them together', async () => {
  openDesktopCatalog('/resources?category=3&category=4&tag=5&tag=7&collection=6&collection=8&language=en&language=ar&file_type=pdf&file_type=epub&access_policy=public&access_policy=members')
  await screen.findByText('کیمیاگر')
  for (const label of ['دسته‌بندی', 'برچسب', 'مجموعه', 'زبان', 'قالب فایل', 'نوع دسترسی']) {
    click(label)
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2)
  }
  change('جست‌وجو در منابع', 'س')
  await waitFor(() => expect(lastRequest()).toEqual({
    page: 1, search: 'س', category: ['3', '4'], tag: ['5', '7'], collection: ['6', '8'],
    language: ['en', 'ar'], file_type: ['pdf', 'epub'], access_policy: ['public', 'members'],
  }))
  click('پاک کردن فیلترها')
  await waitFor(() => expect(lastRequest()).toEqual({ page: 1, search: 'س' }))
  expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0)
})

it('shows a permission denial instead of retrying the catalog', async () => {
  openCatalog('/resources', () => { throw { response: { status: 403 } } })
  expect(await screen.findByRole('alert')).toHaveTextContent('اجازه مشاهده این فهرست را ندارید.')
  expect(screen.getByText('بازگشت به صفحه اصلی')).toHaveAttribute('href', '/')
  expect(screen.queryByText('تلاش دوباره')).toBeNull()
})

it.each([404, 200])('keeps filters and search on recovery from missing page (%s)', async status => {
  openCatalog('/resources?search=book&language=en&language=fa&page=8', ({ page }) => {
    if (page === 1) return [book]
    if (status === 404) throw { response: { status } }
    return []
  })
  fireEvent.click(await screen.findByText('بازگشت به صفحه اول فهرست'))
  await screen.findByText(book.title)
  expect(lastRequest()).toMatchObject({ page: 1, search: 'book', language: ['en', 'fa'] })
})

it('clears search and filters from the empty state', async () => {
  openCatalog('/resources?search=none&language=en', ({ search }) => search ? [] : [book])
  fireEvent.click(await screen.findByText('نمایش همه منابع'))
  await screen.findByText(book.title)
  expect(lastRequest()).toEqual({ search: '', page: 1 })
})

it('retries a transient failure with the original search', async () => {
  const list = vi.fn().mockImplementationOnce(() => { throw new Error('offline') }).mockReturnValue([book])
  openCatalog('/resources?search=book', list)
  fireEvent.click(await screen.findByText('تلاش دوباره'))
  await screen.findByText(book.title)
  expect(list.mock.calls[0][0]).toEqual(list.mock.calls[1][0])
})

it('explains unavailable filters without presenting unrelated results', async () => {
  openCatalog('/resources?tag=1', () => {
    throw { response: { status: 400, data: { code: 'filter_unavailable' } } }
  })
  expect(await screen.findByText(/سرور هنوز از این ترکیب/)).toBeVisible()
  expect(screen.queryByText('تلاش دوباره')).toBeNull()
})

it('uses server-side totals without fetching more pages when a calendar is present', async () => {
  openCatalog('/resources?language=fa', () => ({
    results: [{ ...book, file_hash: 'test', calendar_type: null }], count: 15, next: '?page=2',
  }))
  expect(await screen.findByText('۱۵ عنوان')).toBeVisible()
  expect(axiosClient.get.mock.calls.filter(([url]) => url === '/resources/')).toHaveLength(1)
})

it('restores the catalog scroll after returning to loaded results', async () => {
  const scroll = vi.fn()
  vi.stubGlobal('scrollTo', scroll)
  vi.stubGlobal('scrollY', 965)
  openCatalog('/resources?page=2')
  fireEvent.click(await screen.findByText(book.title))
  expect(scroll).toHaveBeenLastCalledWith(0, 0)
  fireEvent.click(await screen.findByText('بازگشت به کاتالوگ'))
  await screen.findByText(book.title)
  expect(scroll).toHaveBeenLastCalledWith(0, 965)
})
