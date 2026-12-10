import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import axiosClient from '../api/axiosClient'

const firstPage = {
  next: '/api/resources/?page=2',
  previous: null,
  results: [
    { id: 1, title: 'کتاب ناتمام', category: 7, status: 'draft' },
    { id: 2, title: 'کتاب در دسترس', category: 7, status: 'published' },
    { id: 3, title: 'کتاب قدیمی', category: null, status: 'archived' },
  ],
}

function openPage({ role, path = '/dashboard/resources', loadResources }) {
  if (role) localStorage.setItem('access_token', 'test-token')
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async (url, config) => {
    if (url === '/auth/me/') return { data: { role } }
    if (url === '/categories/') return { data: [{ id: 7, name: 'ادبیات' }] }
    if (url === '/resources/') return { data: await loadResources(config.params.page) }
    if (url === '/resources/1/') {
      return { data: { id: 1, title: 'کتاب ناتمام', description: 'توضیحات پیش‌نویس کتاب' } }
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  window.history.replaceState({}, '', path)
  render(<App />)
  return get
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

it.each(['ADMIN', 'LIBRARIAN'])('shows resource titles, categories and statuses from the dashboard for %s', async role => {
  openPage({ role, path: '/dashboard', loadResources: () => firstPage })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('link', { name: 'مدیریت منابع' }))
  const draft = await screen.findByRole('row', { name: /کتاب ناتمام/ })
  expect(within(draft).getByText('ادبیات')).toBeVisible()
  expect(within(draft).getByText('پیش‌نویس')).toBeVisible()
  expect(screen.getByRole('row', { name: /کتاب در دسترس.*منتشرشده/ })).toBeVisible()
  expect(screen.getByRole('row', { name: /کتاب قدیمی.*بایگانی‌شده/ })).toBeVisible()
})

it('navigates to the next page and back without mixing rows', async () => {
  openPage({
    role: 'LIBRARIAN',
    loadResources: page => page === 1 ? firstPage : {
      previous: '/api/resources/',
      next: null,
      results: [{ id: 4, title: 'کتاب صفحه دوم', category: null, status: 'draft' }],
    },
  })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'صفحهٔ بعد' }))
  expect(await screen.findByText('کتاب صفحه دوم')).toBeVisible()
  expect(screen.queryByText('کتاب ناتمام')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'صفحهٔ قبل' }))
  expect(await screen.findByText('کتاب ناتمام')).toBeVisible()
})

it('opens a draft from its title and returns to the same management page', async () => {
  openPage({
    role: 'LIBRARIAN',
    path: '/dashboard/resources?page=2',
    loadResources: page => page === 2 ? firstPage : { results: [] },
  })
  const user = userEvent.setup()
  const main = within(screen.getByRole('main'))
  await user.click(await main.findByRole('link', { name: 'کتاب ناتمام' }))
  expect(await main.findByRole('heading', { name: 'کتاب ناتمام' })).toBeVisible()
  expect(main.getByText('توضیحات پیش‌نویس کتاب')).toBeVisible()
  await user.click(main.getByRole('link', { name: 'بازگشت به مدیریت منابع' }))
  expect(await main.findByRole('link', { name: 'کتاب ناتمام' })).toBeVisible()
})

it('does not show an add resource action inside the management list', async () => {
  openPage({ role: 'ADMIN', loadResources: () => firstPage })
  const main = within(screen.getByRole('main'))
  expect(await main.findByRole('heading', { name: 'مدیریت منابع' })).toBeVisible()
  expect(main.queryByRole('link', { name: 'افزودن منبع' })).toBeNull()
})

it('shows loading and lets the librarian retry a failed list request', async () => {
  let rejectRequest
  const pendingRequest = new Promise((_, reject) => { rejectRequest = reject })
  const loadResources = vi.fn().mockReturnValueOnce(pendingRequest).mockResolvedValue(firstPage)
  openPage({ role: 'LIBRARIAN', loadResources })
  expect(await screen.findByText('در حال دریافت منابع…')).toBeVisible()
  rejectRequest(new Error('Network failed'))
  expect(await screen.findByRole('alert')).toHaveTextContent('دریافت منابع ناموفق بود')
  await userEvent.setup().click(screen.getByRole('button', { name: 'تلاش دوباره' }))
  expect(await screen.findByText('کتاب ناتمام')).toBeVisible()
})

it('shows an empty state when the API returns no resources', async () => {
  openPage({ role: 'ADMIN', loadResources: () => ({ results: [], next: null, previous: null }) })
  expect(await screen.findByText('هنوز منبعی ثبت نشده است.')).toBeVisible()
})

it.each([
  [null, 'ورود به حساب کاربری'],
  ['MEMBER', 'دسترسی به این بخش مجاز نیست'],
  ['RESEARCHER', 'دسترسی به این بخش مجاز نیست'],
])('protects the direct management URL for %s', async (role, heading) => {
  const get = openPage({ role, loadResources: () => firstPage })
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
  expect(get).not.toHaveBeenCalledWith('/resources/', expect.anything())
})
