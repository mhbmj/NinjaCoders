import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Catalog from '../pages/Catalog'
import ResourceDetail from '../pages/ResourceDetail'
import axiosClient from '../api/axiosClient'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLibrarian: false }) }))
vi.mock('../api/axiosClient', () => ({ default: { get: vi.fn() } }))

it('preserves the typed query until a spelling suggestion is selected', async () => {
  axiosClient.get.mockResolvedValueOnce({ data: { results: [], suggestions: ['کتاب'], correction: 'کتاب' } })
    .mockResolvedValueOnce({ data: { results: [], count: 0 } })
  render(<MemoryRouter initialEntries={['/resources?search=کتبا']}><Catalog /></MemoryRouter>)
  const suggestion = await screen.findByRole('button', { name: 'کتاب' })
  expect(screen.getByDisplayValue('کتبا')).toBeVisible()
  fireEvent.click(suggestion)
  expect(await screen.findByDisplayValue('کتاب')).toBeVisible()
})

it('shows translated book details and replaces a broken cover without losing metadata', async () => {
  axiosClient.get.mockResolvedValueOnce({ data: {
    id: 8, title: 'کتاب ترجمه', cover_image: '/missing.png', page_count: 320,
    authors: [{ name: 'سارا' }], translators: [{ name: 'مینا' }, { name: 'علی' }],
  } })
  render(<MemoryRouter initialEntries={['/resources/8']}><Routes>
    <Route path="/resources/:id" element={<ResourceDetail />} />
  </Routes></MemoryRouter>)
  fireEvent.error(await screen.findByRole('img', { name: 'جلد کتاب ترجمه' }))
  expect(screen.getByText('بدون تصویر جلد')).toBeVisible()
  expect(screen.getByText('سارا')).toBeVisible()
  expect(screen.getByText('مینا، علی')).toBeVisible()
  expect(screen.getByText('۳۲۰')).toBeVisible()
  expect(screen.queryByRole('link', { name: 'ویرایش منبع' })).toBeNull()
})

it('loads all pages together, starts a new search and opens the selected resource', async () => {
  const book = { id: 9, title: 'کتاب نمونه' }
  axiosClient.get
    .mockResolvedValueOnce({ data: { results: [book], next: '?page=2', count: 2 } })
    .mockResolvedValueOnce({ data: { results: [{ id: 8, title: 'کتاب دوم' }], count: 2 } })
    .mockResolvedValueOnce({ data: { results: [book], count: 1 } })
    .mockResolvedValueOnce({ data: { ...book, description: 'شرح کتاب' } })
  render(<MemoryRouter initialEntries={['/resources']}><Routes>
    <Route path="/resources" element={<Catalog />} />
    <Route path="/resources/:id" element={<ResourceDetail />} />
  </Routes></MemoryRouter>)
  await screen.findByText('کتاب دوم')
  expect(screen.getByText('کتاب نمونه')).toBeVisible()
  expect(screen.queryByRole('navigation', { name: 'صفحه‌بندی کاتالوگ' })).toBeNull()
  expect(axiosClient.get.mock.calls[1][1].params.page).toBe(2)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'نمونه' } })
  fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }))
  fireEvent.click(await screen.findByRole('link', { name: /کتاب نمونه/ }))
  expect(await screen.findByText('شرح کتاب')).toBeInTheDocument()
  expect(axiosClient.get.mock.calls[2][1].params).toEqual({ page: 1, page_size: 50, search: 'نمونه' })
  const back = screen.getByRole('link', { name: 'بازگشت به کاتالوگ' })
  expect(new URL(back.href).pathname).toBe('/resources')
  expect(new URL(back.href).searchParams.get('search')).toBe('نمونه')
  expect(axiosClient.get.mock.calls[3][0]).toBe('/resources/9/')
})

function showDetails(book, lookup) {
  axiosClient.get.mockReset().mockImplementation(async (path, config) => ({
    data: path === '/resources/8/' ? { id: 8, title: 'اثر نمونه', ...book } : lookup(path, config.params.page),
  }))
  render(<MemoryRouter initialEntries={['/resources/8']}><Routes>
    <Route path="/resources/:id" element={<ResourceDetail />} />
  </Routes></MemoryRouter>)
}

it('resolves publisher and category IDs and stops paging once found', async () => {
  showDetails({ publisher: '7', category: 4 }, (path, page) => {
    if (path === '/categories/') return [{ id: 4, title: 'ادبیات' }]
    return page === 1 ? { results: [{ id: 1, name: 'نشر دیگر' }], next: true }
      : { results: [{ id: 7, name: 'نشر نی' }], next: page === 2 }
  })
  expect(await screen.findByText('نشر نی')).toBeVisible()
  expect(screen.getByText('ادبیات')).toBeVisible()
  expect(axiosClient.get).toHaveBeenCalledTimes(4)
})

it('uses embedded names without requesting lookup lists', async () => {
  showDetails({ publisher: { name: 'نشر چشمه' }, category: { title: 'فلسفه' } })
  expect(await screen.findByText('نشر چشمه')).toBeVisible()
  expect(screen.getByText('فلسفه')).toBeVisible()
  expect(axiosClient.get).toHaveBeenCalledTimes(1)
})

it('shows missing details without extra requests', async () => {
  showDetails({ publisher: null, category: null })
  for (const label of ['ناشر', 'دسته‌بندی']) {
    expect((await screen.findByText(label)).nextElementSibling).toHaveTextContent('نامشخص')
  }
  expect(axiosClient.get).toHaveBeenCalledTimes(1)
})

it('keeps book and category visible when the publisher lookup fails', async () => {
  showDetails({ publisher: 7, category: 4 }, path => {
    if (path === '/publishers/') throw new Error('offline')
    return [{ id: 4, name: 'تاریخ' }]
  })
  expect(await screen.findByText('در دسترس نیست')).toBeVisible()
  expect(screen.getByText('تاریخ')).toBeVisible()
  expect(screen.getByText('اثر نمونه')).toBeVisible()
})
