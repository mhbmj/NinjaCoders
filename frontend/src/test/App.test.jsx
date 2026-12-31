import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import axiosClient from '../api/axiosClient'
import App from '../App'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

it('keeps the catalog accessible when the home preview fails', async () => {
  vi.spyOn(axiosClient, 'get').mockRejectedValue(new Error('offline'))
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('دریافت منابع ممکن نشد.')
  expect(screen.getByRole('link', { name: 'مشاهدهٔ همهٔ منابع' })).toHaveAttribute('href', '/resources')
})

it('distinguishes an empty catalog from a loading error', async () => {
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { results: [] } })
  render(<App />)
  expect(await screen.findByText('هنوز منبعی ثبت نشده است.')).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each(['keyboard', 'click'])('opens a header suggestion by %s with a return path to search results', async method => {
  const book = { id: 8, title: 'سفرنامه', cover_image: '/cover.jpg', authors: [{ name: 'سارا' }] }
  vi.spyOn(axiosClient, 'get').mockImplementation(async (path, config) => ({
    data: path === '/resources/8/' ? book : { results: config.params.search === 'س' ? [book] : [] },
  }))
  render(<App />)
  expect(screen.getAllByRole('search')).toHaveLength(1)
  const field = within(screen.getByRole('banner')).getByRole('combobox')
  expect(screen.getByRole('link', { name: 'کاوش در منابع' })).toHaveAttribute('href', '/resources')
  field.focus()
  fireEvent.change(field, { target: { value: 'س' } })
  const suggestion = await screen.findByRole('option', { name: /سفرنامه.*سارا/ })
  expect(suggestion.querySelector('img')).toHaveAttribute('src', '/cover.jpg')
  if (method === 'click') fireEvent.click(suggestion)
  else {
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    expect(suggestion).toHaveAttribute('aria-selected', 'true')
    fireEvent.submit(screen.getByRole('search'))
  }
  expect(window.location.pathname).toBe('/resources/8')
  const link = await screen.findByRole('link', { name: 'بازگشت به کاتالوگ' })
  expect(new URL(link.href).searchParams.get('search')).toBe('س')
})

it('keeps filters off the homepage and sends a simple search to the catalog', async () => {
  const books = Array.from({ length: 5 }, (_, id) => ({ id, title: 'اثر ' + id }))
  const get = vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { results: books, count: 5 } })
  render(<App />)
  expect(await screen.findByText('اثر 3')).toBeVisible()
  expect(screen.queryByText('اثر 4')).toBeNull()
  expect(screen.queryByRole('button', { name: 'فیلترها' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'کاتالوگ منابع', hidden: true })).toBeNull()
  expect(screen.getByRole('link', { name: 'مشاهدهٔ همهٔ منابع' })).toHaveAttribute('href', '/resources')
  const term = 'هنر & علم'
  fireEvent.change(screen.getByLabelText('جست‌وجو در منابع'), { target: { value: '  ' + term + '  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }))
  expect(await screen.findByRole('button', { name: 'فیلترها' })).toBeVisible()
  expect(window.location.pathname).toBe('/resources')
  expect(screen.getByLabelText('جست‌وجو در منابع')).toHaveValue(term)
  expect(get.mock.calls.at(-1)[1].params).toEqual({ search: term, page: 1 })
  expect(await screen.findByText('اثر 4')).toBeVisible()
})

it('transitions on navigation but preserves the search field during live updates', async () => {
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { results: [], count: 0 } })
  render(<App />)
  const home = screen.getByRole('main').firstElementChild
  const header = screen.getByRole('banner')
  fireEvent.click(screen.getByRole('link', { name: 'مشاهدهٔ همهٔ منابع' }))
  const catalog = screen.getByRole('main').firstElementChild
  expect(catalog).not.toBe(home)
  expect(catalog).toHaveClass('page-enter')
  expect(screen.getByRole('banner')).toBe(header)
  const input = screen.getByLabelText('جست‌وجو در منابع')
  input.focus()
  fireEvent.change(input, { target: { value: 'س' } })
  await screen.findByText('نتایج جست‌وجو')
  expect(screen.getByRole('main').firstElementChild).toBe(catalog)
  expect(input).toHaveFocus()
})

it('keeps a single dashboard menu across repeated navigation', async () => {
  localStorage.setItem('access_token', 'test-token')
  vi.spyOn(axiosClient, 'get').mockImplementation(async path => ({
    data: path === '/auth/me/' ? { role: 'ADMIN' } : [],
  }))
  window.history.replaceState({}, '', '/dashboard')
  render(<App />)
  const menu = { name: 'منوی پنل' }
  await screen.findByRole('navigation', menu)
  fireEvent.click(screen.getByRole('button', { name: 'جمع کردن منو' }))
  for (const name of ['مدیریت منابع', 'مجموعه‌ها و برچسب‌ها', 'مدیریت کاربران', 'مدیریت اشتراک‌ها', 'پیشخوان', 'مدیریت منابع']) {
    fireEvent.click(within(screen.getByRole('navigation', menu)).getByRole('link', { name }))
    expect(screen.getAllByRole('navigation', menu)).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'گسترش منوی پنل' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('navigation', menu).querySelectorAll('[aria-current="page"]')).toHaveLength(1)
  }
  await screen.findByRole('heading', { name: 'مدیریت منابع' })
})

it('opens the full catalog for an empty search', async () => {
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { results: [], count: 0 } })
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }))
  expect(await screen.findByRole('heading', { name: 'کاتالوگ منابع' })).toBeVisible()
  expect(window.location.pathname + window.location.search).toBe('/resources')
})

it('preserves filters and pagination from a bookmarked home search', async () => {
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async path => ({
    data: path === '/resources/' ? { results: [{ id: 8, title: 'اثر قبلی' }], count: 11 } : [],
  }))
  window.history.replaceState({}, '', '/?search=book&language=fa&page=2')
  render(<App />)
  expect(await screen.findByText('اثر قبلی')).toBeVisible()
  expect(window.location.pathname).toBe('/resources')
  expect(screen.getByRole('button', { name: 'حذف زبان فارسی' })).toBeVisible()
  expect(get.mock.calls.find(([path]) => path === '/resources/')[1].params)
    .toEqual({ search: 'book', language: ['fa'], page: 2 })
})

it.each([
  ['ADMIN', 'پنل مدیر'],
  ['LIBRARIAN', 'پنل کتابدار'],
  ['MEMBER', 'دسترسی به این بخش مجاز نیست'],
  ['RESEARCHER', 'دسترسی به این بخش مجاز نیست'],
  [null, 'ورود به حساب کاربری'],
])('checks dashboard access and navigation for %s', async (role, title) => {
  if (role) {
    localStorage.setItem('access_token', 'test-token')
    vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { role } })
  }
  window.history.replaceState({}, '', '/dashboard')
  render(<App />)
  const main = within(screen.getByRole('main'))
  expect(await main.findByRole('heading', { name: title })).toBeVisible()
  const panelLink = screen.queryByRole('link', { name: /^پنل / })
  if (role === 'ADMIN' || role === 'LIBRARIAN') {
    const menu = within(main.getByRole('navigation', { name: 'منوی پنل' }))
    const users = menu.queryByRole('link', { name: 'مدیریت کاربران' })
    expect(menu.getByRole('link', { name: 'مجموعه‌ها و برچسب‌ها' })).toHaveAttribute('href', '/dashboard/collections')
    if (role === 'ADMIN') expect(users).toHaveAttribute('href', '/dashboard/users')
    else expect(users).toBeNull()
    const subscriptions = menu.queryByRole('link', { name: 'مدیریت اشتراک‌ها' })
    if (role === 'ADMIN') {
      expect(subscriptions).toHaveAttribute('href', '/dashboard/subscriptions')
      expect(menu.getByRole('link', { name: 'مجوزهای دسترسی' })).toHaveAttribute('href', '/dashboard/permissions')
    } else {
      expect(subscriptions).toBeNull()
      expect(menu.queryByText('مجوزهای دسترسی')).toBeNull()
    }
    expect(panelLink).toHaveAttribute('href', '/dashboard')
    expect(main.getByRole('link', { name: 'افزودن منبع' })).toHaveAttribute('href', '/create-resource')
  } else {
    expect(panelLink).toBeNull()
  }
})

it.each(['LIBRARIAN', 'ADMIN', 'MEMBER'])('checks collection management access for %s', async role => {
  localStorage.setItem('access_token', 'test-token')
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async path => ({
    data: path === '/auth/me/' ? { role } : [],
  }))
  window.history.replaceState({}, '', '/dashboard/collections')
  render(<App />)
  if (role === 'MEMBER') {
    expect(await screen.findByText('دسترسی به این بخش مجاز نیست')).toBeVisible()
    expect(get.mock.calls.some(([path]) => path === '/collections/')).toBe(false)
  } else {
    expect(await screen.findByText('هنوز مجموعه‌ای ثبت نشده است.')).toBeVisible()
  }
})

it.each(['LIBRARIAN', 'MEMBER'])('blocks direct permission management for %s', async role => {
  localStorage.setItem('access_token', 'test-token')
  const get = vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { role } })
  window.history.replaceState({}, '', '/dashboard/permissions')
  render(<App />)
  expect(await screen.findByText('دسترسی به این بخش مجاز نیست')).toBeVisible()
  expect(get.mock.calls.some(([url]) => url.includes('/admin/'))).toBe(false)
})

it('opens the login page from the application entry route with the shared header', () => {
  window.history.replaceState({}, '', '/login')
  try {
    render(<App />)
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('heading', {
      name: 'ورود به حساب کاربری',
    })).toBeVisible()
  } finally {
    window.history.replaceState({}, '', '/')
  }
})

it('keeps all results selected when slow suggestions arrive', async () => {
  vi.spyOn(axiosClient, 'get').mockImplementation(async (_, config) => ({
    data: { results: config.params.search ? [{ id: 8, title: 'اثر تازه' }] : [] },
  }))
  render(<App />)
  const field = screen.getByRole('combobox')
  fireEvent.change(field, { target: { value: 'اثر' } })
  fireEvent.keyDown(field, { key: 'ArrowDown' })
  const all = screen.getByRole('option', { name: /همهٔ نتایج/ })
  await screen.findByRole('option', { name: /اثر تازه/ })
  expect(all).toHaveAttribute('aria-selected', 'true')
  expect(field).toHaveAttribute('aria-activedescendant', all.id)
  fireEvent.submit(screen.getByRole('search'))
  expect(window.location.pathname).toBe('/resources')
  expect(new URLSearchParams(window.location.search).get('search')).toBe('اثر')
})

it('offers a way out of an unknown route', () => {
  window.history.replaceState({}, '', '/missing')
  render(<App />)
  expect(screen.getByRole('heading', { name: /۴۰۴/ })).toBeVisible()
  expect(screen.getByRole('link', { name: 'بازگشت به کاتالوگ' })).toHaveAttribute('href', '/resources')
})

it('returns from the mobile panel menu with Escape and skips panel navigation', async () => {
  localStorage.setItem('access_token', 'test-token')
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { role: 'ADMIN' } })
  window.history.replaceState({}, '', '/dashboard')
  render(<App />)
  const trigger = await screen.findByRole('button', { name: /باز کردن منوی پنل/ })
  fireEvent.click(trigger)
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(screen.getByRole('link', { name: 'پیشخوان' }), { key: 'Escape' })
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(trigger).toHaveFocus()
  fireEvent.click(screen.getByRole('link', { name: 'رفتن به محتوای اصلی' }))
  expect(screen.getByRole('region', { name: 'محتوای پنل' })).toHaveFocus()
})
