import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import client from '../api/axiosClient'

const plan = { id: 2, title: 'ماهانه', duration_days: 30, is_active: true }
const active = { id: 7, user: { id: 5 }, plan, status: 'active', start_date: '2026-12-01', end_date: '2026-12-31' }
const path = '/admin/subscriptions/'
function open({ role = 'ADMIN', history = [], unavailable = false } = {}) {
  if (role) localStorage.setItem('access_token', 'test')
  const get = vi.spyOn(client, 'get').mockImplementation(async (url, config) => {
    if (url === '/auth/me/') return { data: { id: 1, role, username: 'admin', account_status: 'active' } }
    if (unavailable) throw Object.assign(new Error(), { response: { status: 404 } })
    if (url === '/admin/users/') return { data: { count: 1, results: [{ id: 5, username: 'sara', role: 'MEMBER', account_status: 'active' }] } }
    if (url === '/subscription-plans/') return { data: { results: [plan, { ...plan, id: 3, title: 'قدیمی', is_active: false }] } }
    if (url === path && config.params.user_id === 5) return { data: { results: history } }
    throw new Error(url)
  })
  const post = vi.spyOn(client, 'post').mockImplementation(async url => {
    history = [{ ...active, status: url.endsWith('/cancel/') ? 'canceled' : 'active' }]
    return { data: history[0] }
  })
  window.history.replaceState({}, '', '/dashboard/subscriptions')
  render(<App />)
  return { get, post }
}
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})
const button = name => screen.getByRole('button', { name })
const click = async name => fireEvent.click(await screen.findByRole('button', { name }))
async function choose() {
  await click(/sara.*مدیریت/)
  const field = await screen.findByRole('combobox', { name: 'طرح اشتراک' })
  expect(field).toHaveAttribute('placeholder', 'انتخاب طرح')
  fireEvent.click(field)
  expect(screen.queryByRole('option', { name: 'انتخاب طرح' })).toBeNull()
  fireEvent.change(field, { target: { value: 'ماه' } })
  fireEvent.click(screen.getByRole('option', { name: /ماهانه/ }))
  expect(field).toHaveValue('ماهانه · ۳۰ روز')
}

it.each([null, 'LIBRARIAN', 'MEMBER', 'RESEARCHER'])('blocks %s before admin requests', async role => {
  const { get } = open({ role })
  await screen.findByRole('heading', { name: role ? 'دسترسی به این بخش مجاز نیست' : 'ورود به حساب کاربری' })
  expect(get.mock.calls.some(([url]) => url.startsWith('/admin/'))).toBe(false)
})

it('shows scheduled subscriptions without offering another activation or renewal', async () => {
  open({ history: [{ ...active, status: 'scheduled' }] })
  await click(/sara.*مدیریت/)
  expect(await screen.findByText('زمان‌بندی‌شده')).toBeVisible()
  expect(screen.queryByRole('button', { name: /فعال‌سازی اشتراک|تمدید اشتراک/ })).toBeNull()
})

it('searches users, activates a plan after confirmation and refreshes the account', async () => {
  const { get, post } = open()
  fireEvent.change(await screen.findByLabelText('جست‌وجوی کاربران'), { target: { value: 'sara' } })
  await click('جست‌وجو')
  await choose()
  expect(get).toHaveBeenCalledWith('/admin/users/', expect.objectContaining({ params: { page: 1, search: 'sara' } }))
  expect(screen.queryByText('قدیمی', { exact: false })).toBeNull()
  await click('فعال‌سازی اشتراک')
  expect(post).not.toHaveBeenCalled()
  await click('تأیید فعال‌سازی')
  await screen.findByText('فعال')
  expect(post).toHaveBeenCalledWith(path, { user_id: 5, plan_id: 2 }, { headers: { 'Idempotency-Key': expect.any(String) } })
  expect(get.mock.calls.filter(([url]) => url === path)).toHaveLength(2)
})

it.each(['active', 'expired', 'canceled'])('renews %s with the same key on retry', async status => {
  const { post } = open({ history: [{ ...active, status }] })
  post.mockRejectedValueOnce(new Error('timeout'))
  await choose()
  await click('تمدید اشتراک')
  await click('تأیید تمدید')
  await click('تلاش دوباره')
  await screen.findByText('اشتراک تمدید شد.')
  expect(post.mock.calls[0]).toEqual(post.mock.calls[1])
  expect(post.mock.calls[0][0]).toBe(path + '7/renew/')
  expect(post.mock.calls[0][2].headers['Idempotency-Key']).toMatch(/^[a-f0-9-]{36}$/i)
})

it('allows backing out and cancels only the active subscription', async () => {
  const { post } = open({ history: [{ ...active, id: 9, status: 'expired' }, active] })
  await choose()
  await click('لغو اشتراک')
  await click('انصراف')
  expect(post).not.toHaveBeenCalled()
  await click('لغو اشتراک')
  await click('تأیید لغو')
  await screen.findByText('لغوشده')
  expect(post).toHaveBeenCalledWith(path + '7/cancel/', {})
  expect(screen.queryByRole('button', { name: 'لغو اشتراک' })).toBeNull()
})

it('locks a pending request and translates invalid plans', async () => {
  const { post } = open()
  let fail
  post.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
  await choose()
  await click('فعال‌سازی اشتراک')
  await click('تأیید فعال‌سازی')
  expect(button('در حال ثبت…')).toBeDisabled()
  fail({ response: { status: 400, data: { code: 'invalid_plan' } } })
  await screen.findByText('طرح انتخاب‌شده معتبر یا فعال نیست.')
  expect(post).toHaveBeenCalledTimes(1)
})

it('rejects a subscription returned for another account', async () => {
  const { post } = open({ history: [{ ...active, user: { id: 12 } }] })
  await click(/sara.*مدیریت/)
  await screen.findByRole('alert')
  expect(screen.queryByRole('button', { name: 'لغو اشتراک' })).toBeNull()
  expect(post).not.toHaveBeenCalled()
})

it('allows cancellation when the plan catalog is unavailable', async () => {
  const { get, post } = open({ history: [active] })
  const original = get.getMockImplementation()
  get.mockImplementation((url, config) => url === '/subscription-plans/' ? Promise.reject(new Error()) : original(url, config))
  await click(/sara.*مدیریت/)
  await screen.findByText('طرح‌ها دریافت نشدند.')
  await click('لغو اشتراک')
  await click('تأیید لغو')
  await screen.findByText('لغوشده')
  expect(post).toHaveBeenCalledTimes(1)
})

it('shows a service error without creating fake users', async () => {
  const { post } = open({ unavailable: true })
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('در دسترس نیست'))
  expect(post).not.toHaveBeenCalled()
})

it('searches live, keeps the query after returning and clears it', async () => {
  const { get } = open()
  const input = await screen.findByLabelText('جست‌وجوی کاربران')
  fireEvent.change(input, { target: { value: ' sara ' } })
  const lastSearch = () => get.mock.calls.filter(([url]) => url === '/admin/users/').at(-1)?.[1].params.search
  await waitFor(() => expect(lastSearch()).toBe('sara'))
  await click(/sara.*مدیریت/)
  await click('تغییر کاربر')
  expect(screen.getByLabelText('جست‌وجوی کاربران')).toHaveValue('sara')
  await click('پاک کردن جست‌وجو')
  await waitFor(() => expect(lastSearch()).toBe(''))
  expect(await screen.findByText('عضو عادی')).toBeVisible()
})

it('pins the signed-in account above search results without duplicating it', async () => {
  const { get } = open()
  await screen.findByText('حساب شما')
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('admin')
  get.mockResolvedValueOnce({ data: { results: [{ id: '1', username: 'admin', role: 'ADMIN' }] } })
  fireEvent.change(screen.getByLabelText('جست‌وجوی کاربران'), { target: { value: 'admin' } })
  await screen.findByText('حساب شما')
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(button(/admin.*مدیریت/)).toBeVisible()
})
