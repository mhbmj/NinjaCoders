import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Catalog from '../pages/Catalog'
import ResourceDetail from '../pages/ResourceDetail'
import axiosClient from '../api/axiosClient'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLibrarian: false }) }))
vi.mock('../api/axiosClient', () => ({ default: { get: vi.fn() } }))

it('paginates, starts a new search and opens the selected resource', async () => {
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
  fireEvent.click(await screen.findByText('بعدی'))
  await screen.findByText('کتاب دوم')
  expect(axiosClient.get.mock.calls[1][1].params.page).toBe(2)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'نمونه' } })
  fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }))
  fireEvent.click(await screen.findByRole('link', { name: /کتاب نمونه/ }))
  expect(await screen.findByText('شرح کتاب')).toBeInTheDocument()
  expect(axiosClient.get.mock.calls[2][1].params).toEqual({ page: 1, search: 'نمونه' })
  const back = screen.getByRole('link', { name: 'بازگشت به کاتالوگ' })
  expect(new URL(back.href).pathname).toBe('/resources')
  expect(new URL(back.href).searchParams.get('search')).toBe('نمونه')
  expect(axiosClient.get.mock.calls[3][0]).toBe('/resources/9/')
})
