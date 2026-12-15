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

it('keeps filters off the homepage and sends a simple search to the catalog', async () => {
  const books = Array.from({ length: 5 }, (_, id) => ({ id, title: 'اثر ' + id }))
  const get = vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { results: books, count: 5 } })
  render(<App />)
  expect(await screen.findByText('اثر 3')).toBeVisible()
  expect(screen.queryByText('اثر 4')).toBeNull()
  expect(screen.queryByRole('button', { name: 'جست‌وجوی پیشرفته' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'کاتالوگ منابع', hidden: true })).toBeNull()
  expect(screen.getByRole('link', { name: 'مشاهدهٔ همهٔ منابع' })).toHaveAttribute('href', '/resources')
  const term = 'هنر & علم'
  fireEvent.change(screen.getByLabelText('جست‌وجو در منابع'), { target: { value: '  ' + term + '  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }))
  expect(await screen.findByRole('button', { name: 'جست‌وجوی پیشرفته' })).toBeVisible()
  expect(window.location.pathname).toBe('/resources')
  expect(screen.getByLabelText('جست‌وجو در منابع')).toHaveValue(term)
  expect(get.mock.calls.at(-1)[1].params).toEqual({ search: term, page: 1 })
  expect(await screen.findByText('اثر 4')).toBeVisible()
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
    .toEqual({ search: 'book', language: 'fa', page: 2 })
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
