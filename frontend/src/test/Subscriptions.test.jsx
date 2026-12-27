import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import axiosClient from '../api/axiosClient'

const plan = { id: 2, title: 'سه ماهه', duration_days: 90, price: '400000.00', download_limit: 30, is_active: true }
const plans = { results: [plan, { ...plan, id: 3, title: 'طرح قدیمی', is_active: false }] }

function openPage({ account, catalog = () => plans } = {}) {
  if (account) localStorage.setItem('access_token', 'test')
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async path => {
    if (path === '/auth/me/') return { data: { id: 1, role: 'MEMBER' } }
    if (path === '/subscription-plans/') return { data: await catalog() }
    if (path === '/subscriptions/me/') return { data: await account() }
    throw new Error(path)
  })
  window.history.replaceState({}, '', '/subscriptions')
  render(<App />)
  return get
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

it('shows only active plans to guests and keeps account data private', async () => {
  const get = openPage()
  expect(await screen.findByText('سه ماهه')).toBeVisible()
  expect(screen.getByText('۴۰۰٬۰۰۰ ریال')).toBeVisible()
  expect(screen.getByText(/مدیر کتابخانه/)).toBeVisible()
  expect(screen.getByText('۹۰ روز')).toBeVisible()
  expect(screen.getByText('۳۰ دانلود')).toBeVisible()
  expect(screen.queryByText('طرح قدیمی')).toBeNull()
  expect(screen.getByRole('link', { name: 'طرح‌های اشتراک' })).toHaveAttribute('href', '/subscriptions')
  expect(screen.getByRole('link', { name: 'ورود برای مشاهدهٔ اشتراک' })).toHaveAttribute('href', '/login')
  expect(get.mock.calls.map(([path]) => path)).not.toContain('/subscriptions/me/')
})

it.each([['active', 'فعال'], ['scheduled', 'زمان‌بندی‌شده'], ['expired', 'منقضی‌شده'], ['canceled', 'لغوشده']])('shows server status %s', async (status, label) => {
  openPage({ account: () => ({
    has_subscription: true,
    subscription: { plan, status, start_date: '2026-12-01T09:00:00Z', end_date: '2027-03-01T09:00:00Z', days_remaining: 82 },
  }) })
  expect(await screen.findByText(label)).toBeVisible()
  expect(screen.getByText(/۱۴۰۵.*آذر|آذر.*۱۴۰۵/)).toBeVisible()
  if (status === 'active') expect(screen.getByText('۸۲ روز')).toBeVisible()
  else expect(screen.queryByText('۸۲ روز')).toBeNull()
})

it('distinguishes no subscription from an empty plan catalog', async () => {
  openPage({ account: () => ({ has_subscription: false, subscription: null }), catalog: () => ({ results: [] }) })
  expect(await screen.findByText('اشتراکی برای حساب شما ثبت نشده است.')).toBeVisible()
  expect(screen.getByText('در حال حاضر طرح فعالی وجود ندارد.')).toBeVisible()
})

it('retries failed plans independently of the subscription', async () => {
  const catalog = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(plans)
  openPage({ account: () => ({ has_subscription: false }), catalog })
  await userEvent.setup().click(await screen.findByRole('button', { name: 'تلاش دوباره' }))
  expect(await screen.findByText('سه ماهه')).toBeVisible()
  expect(screen.getByText('اشتراکی برای حساب شما ثبت نشده است.')).toBeVisible()
})

it('returns from login to the subscription page', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const get = openPage()
  get.mockImplementation(async path => {
    if (path === '/subscriptions/me/') return { data: { has_subscription: false } }
    return { data: plans }
  })
  vi.spyOn(axiosClient, 'post').mockResolvedValue({ data: { access: 'test', user: { role: 'MEMBER' } } })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('link', { name: 'ورود برای مشاهدهٔ اشتراک' }))
  await user.type(document.querySelector('input[name="username"]'), 'reader')
  await user.type(document.querySelector('input[name="password"]'), 'example')
  await user.click(screen.getByRole('button', { name: /ورود به سامانه/ }))
  expect(await screen.findByText('اشتراکی برای حساب شما ثبت نشده است.')).toBeVisible()
})

it('uses real plan requests even for a legacy preview URL', async () => {
  const get = vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: plans })
  window.history.replaceState({}, '', '/subscriptions?preview=active')
  render(<App />)
  expect(await screen.findByText('سه ماهه')).toBeVisible()
  expect(get.mock.calls.map(([url]) => url)).toEqual(['/subscription-plans/'])
  expect(screen.queryByText('فعال')).toBeNull()
})

it('keeps plans visible when the account is forbidden', async () => {
  openPage({ account: () => Promise.reject({ response: { status: 403 } }) })
  expect(await screen.findByRole('alert')).toHaveTextContent('دسترسی')
  expect(screen.getByText('سه ماهه')).toBeVisible()
})
