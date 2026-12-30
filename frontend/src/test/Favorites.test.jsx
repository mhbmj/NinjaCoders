import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import App from '../App'
import client from '../api/axiosClient'

const add = /^افزودن به علاقه/
const remove = /^حذف از علاقه/
const book = { id: 7, title: 'مزرعه حیوانات', file_type: 'pdf', authors: [{ name: 'جورج اورول' }], status: 'published' }
const heart = name => screen.findByRole('button', { name })

function open(path, saved = false, guest = false) {
  if (!guest) localStorage.setItem('access_token', 'test')
  window.history.replaceState({}, '', path)
  vi.spyOn(toast, 'success').mockImplementation(() => {})
  vi.spyOn(toast, 'error').mockImplementation(() => {})
  vi.spyOn(client, 'post').mockResolvedValue({})
  const put = vi.spyOn(client, 'put').mockImplementation(async () => { saved = true })
  const del = vi.spyOn(client, 'delete').mockImplementation(async () => { saved = false })
  const get = vi.spyOn(client, 'get').mockImplementation(async url => {
    const item = { ...book, is_favorite: saved }
    if (url === '/auth/me/') return { data: { id: 21, username: 'test', role: 'MEMBER' } }
    if (url === '/resources/') return { data: { results: [item], count: 1 } }
    if (url === '/resources/7/') return { data: {
      ...item, online_read_url: '/api/resources/7/read/', access: { online_read: { allowed: true } },
    } }
    if (url === '/auth/me/favorites/') {
      return { data: { results: saved ? [item] : [], count: Number(saved), page: 1, pages: 1 } }
    }
    return { data: [] }
  })
  render(<App />)
  return { put, del, get }
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

it('saves from the catalog without navigating, then removes from book details', async () => {
  const { put, del } = open('/resources')
  fireEvent.click(await heart(add))
  expect(await heart(remove)).toHaveAttribute('aria-pressed', 'true')
  expect(put).toHaveBeenCalledWith('/auth/me/favorites/7/', {}, expect.anything())
  expect(location.pathname).toBe('/resources')
  fireEvent.click(screen.getByText(book.title))
  await screen.findByRole('heading', { level: 1, name: book.title })
  fireEvent.click(await heart(remove))
  expect(await heart(add)).toHaveAttribute('aria-pressed', 'false')
  expect(del).toHaveBeenCalledWith('/auth/me/favorites/7/', expect.anything())
})

it('keeps the active shelf and search when returning from details and refreshes after removal', async () => {
  const { get } = open('/my-library/favorites?search=orwell', true)
  await heart(remove)
  const nav = within(screen.getByRole('navigation', { name: 'ناوبری حساب کاربری' }))
  expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('علاقه‌مندی‌ها')
  expect(get).toHaveBeenCalledWith('/auth/me/favorites/', expect.objectContaining({ params: { search: 'orwell', page: 1 } }))
  fireEvent.click(screen.getByText(book.title))
  fireEvent.click(await screen.findByRole('link', { name: 'مطالعه آنلاین' }))
  fireEvent.click(await screen.findByRole('link', { name: 'بازگشت به جزئیات منبع' }))
  fireEvent.click(await screen.findByRole('link', { name: 'بازگشت به علاقه‌مندی‌ها' }))
  expect(await screen.findByDisplayValue('orwell')).toBeVisible()
  fireEvent.click(await heart(remove))
  fireEvent.click(await screen.findByText('نمایش همه علاقه‌مندی‌ها'))
  expect(await screen.findByText('هنوز کتابی ذخیره نکرده‌ای')).toBeVisible()
  expect(location.search).toBe('')
})

it('blocks repeat requests while saving and preserves the previous state on failure', async () => {
  const { put } = open('/resources/7')
  let reject
  put.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
  const button = await heart(add)
  fireEvent.click(button)
  fireEvent.click(button)
  expect(button).toBeDisabled()
  expect(put).toHaveBeenCalledTimes(1)
  reject(new Error('offline'))
  await waitFor(() => expect(button).toBeEnabled())
  expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(toast.error).toHaveBeenCalled()
})

it('sends guests to login without changing favorites', async () => {
  const { put } = open('/resources/7', false, true)
  fireEvent.click(await heart(add))
  await waitFor(() => expect(location.pathname).toBe('/login'))
  expect(put).not.toHaveBeenCalled()
})
