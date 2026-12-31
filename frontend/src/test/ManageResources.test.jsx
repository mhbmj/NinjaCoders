import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import axiosClient from '../api/axiosClient'

const firstPage = {
  next: '/api/resources/?page=2',
  previous: null,
  results: [
    { id: 1, version: 3, title: 'کتاب ناتمام', category: 7, status: 'draft' },
    { id: 2, version: 4, title: 'کتاب در دسترس', category: 7, status: 'published' },
    { id: 3, version: 8, title: 'کتاب قدیمی', category: null, status: 'archived' },
  ],
}

function openPage({ role, path = '/dashboard/resources', loadResources }) {
  if (role) localStorage.setItem('access_token', 'test-token')
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async (url, config) => {
    if (url === '/auth/me/') return { data: { role } }
    if (url === '/categories/') return { data: [{ id: 7, name: 'ادبیات' }] }
    if (url === '/resources/') return { data: await loadResources(config.params.page) }
    if (url === '/resources/1/') {
      return { data: { id: 1, version: 6, title: 'کتاب ناتمام', description: 'توضیحات پیش‌نویس کتاب' } }
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  window.history.replaceState({}, '', path)
  render(<App />)
  return get
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

function extractionPage(...stages) {
  return { results: stages.map((status, index) => ({
    ...firstPage.results[index],
    processing: { status, can_retry: status === 'failed', attempt_id: 'current' },
  })) }
}

async function advance(ms) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

it('polls once per page until all extractions finish and preserves unsent search text', async () => {
  vi.useFakeTimers()
  const loadResources = vi.fn()
    .mockResolvedValueOnce(extractionPage('pending', 'processing'))
    .mockResolvedValueOnce(extractionPage('processing', 'ready'))
    .mockResolvedValue(extractionPage('failed', 'ready'))
  const get = openPage({ role: 'ADMIN', path: '/dashboard/resources?search=book&page=2', loadResources })
  await advance(0)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'عبارت جدید' } })
  expect(screen.getByText(/استخراج متن • در صف/)).toBeVisible()
  await advance(4999)
  expect(loadResources).toHaveBeenCalledTimes(1)
  await advance(1)
  expect(screen.getByText(/استخراج متن • آماده/)).toBeVisible()
  expect(screen.getByRole('searchbox')).toHaveValue('عبارت جدید')
  expect(get).toHaveBeenLastCalledWith('/resources/', expect.objectContaining({
    params: expect.objectContaining({ page: 2, search: 'book', include_processing: true }),
  }))
  await advance(5000)
  expect(screen.getByRole('button', { name: 'تلاش مجدد برای کتاب ناتمام' })).toBeVisible()
  await advance(15000)
  expect(loadResources).toHaveBeenCalledTimes(3)
  expect(get.mock.calls.filter(([url]) => url === '/categories/')).toHaveLength(1)
})

it('pauses while hidden, resumes on return and stops when the filtered list becomes empty', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const loadResources = vi.fn().mockResolvedValueOnce(extractionPage('processing')).mockResolvedValue({ results: [] })
  const get = openPage({ role: 'LIBRARIAN', path: '/dashboard/resources?processing_status=processing', loadResources })
  await advance(0)
  hidden.mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange'))
  await advance(10000)
  expect(loadResources).toHaveBeenCalledTimes(1)
  hidden.mockReturnValue(false)
  fireEvent(document, new Event('visibilitychange'))
  await advance(0)
  expect(get).toHaveBeenLastCalledWith('/resources/', expect.objectContaining({
    params: expect.objectContaining({ processing_status: 'processing' }),
  }))
  expect(screen.getByText('منبعی با این مشخصات پیدا نشد.')).toBeVisible()
  await advance(10000)
  expect(loadResources).toHaveBeenCalledTimes(2)
})

it('cancels slow polls on filter changes and ignores their late responses', async () => {
  vi.useFakeTimers()
  let finish
  const pending = new Promise(resolve => { finish = resolve })
  const loadResources = vi.fn().mockResolvedValueOnce(extractionPage('pending'))
    .mockReturnValueOnce(pending).mockResolvedValue(extractionPage('ready'))
  const get = openPage({ role: 'ADMIN', loadResources })
  await advance(0)
  await advance(15000)
  expect(loadResources).toHaveBeenCalledTimes(2)
  const signal = get.mock.lastCall[1].signal
  expect(screen.getByText('کتاب ناتمام')).toBeVisible()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'کتاب' } })
  fireEvent.submit(screen.getByRole('search'))
  await advance(0)
  expect(signal.aborted).toBe(true)
  finish(extractionPage('failed'))
  await advance(10000)
  expect(screen.getByText(/استخراج متن • آماده/)).toBeVisible()
  expect(loadResources).toHaveBeenCalledTimes(3)
})

it('retains rows across a temporary poll failure but removes them when access is denied', async () => {
  vi.useFakeTimers()
  const loadResources = vi.fn().mockResolvedValueOnce(extractionPage('processing'))
    .mockRejectedValueOnce(new Error('offline')).mockRejectedValue({ response: { status: 403 } })
  openPage({ role: 'LIBRARIAN', loadResources })
  await advance(0)
  await advance(5000)
  expect(screen.getByText('کتاب ناتمام')).toBeVisible()
  expect(screen.getByText(/به‌روزرسانی وضعیت استخراج انجام نشد/)).toBeVisible()
  await advance(5000)
  expect(screen.queryByText('کتاب ناتمام')).toBeNull()
  expect(screen.getByRole('alert')).toHaveTextContent('اجازه مدیریت منابع را ندارید.')
  await advance(10000)
  expect(loadResources).toHaveBeenCalledTimes(3)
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

it('shows the server count, collapses the panel menu and opens a resource', async () => {
  openPage({ role: 'ADMIN', path: '/dashboard', loadResources: () => ({ ...firstPage, count: 23 }) })
  expect(await screen.findByText('۲۳')).toBeVisible()
  const user = userEvent.setup()
  const toggle = screen.getByRole('button', { name: 'جمع کردن منو' })
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await user.click(screen.getByText('کتاب ناتمام'))
  expect(await screen.findByText('توضیحات پیش‌نویس کتاب')).toBeVisible()
  expect(screen.getByRole('link', { name: 'بازگشت به مدیریت منابع' })).toHaveAttribute('href', '/dashboard/resources')
})

it('starts collapsed on mobile and resets the menu after navigation', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  openPage({ role: 'LIBRARIAN', path: '/dashboard', loadResources: () => firstPage })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'پیشخوان، باز کردن منوی پنل' }))
  await user.click(screen.getByRole('link', { name: 'مدیریت منابع' }))
  expect(await screen.findByRole('heading', { name: 'مدیریت منابع' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'مدیریت منابع، باز کردن منوی پنل' })).toHaveAttribute('aria-expanded', 'false')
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

it('archives from the table after confirmation and keeps the archived row', async () => {
  openPage({ role: 'LIBRARIAN', loadResources: () => firstPage })
  let finish
  const archive = vi.spyOn(axiosClient, 'delete').mockReturnValue(new Promise(resolve => { finish = resolve }))
  const user = userEvent.setup()
  const row = within(await screen.findByRole('row', { name: /کتاب ناتمام/ }))
  const action = row.getByRole('button', { name: 'بایگانی کتاب ناتمام' })
  await user.click(action)
  expect(screen.getByRole('dialog')).toHaveTextContent('کتاب ناتمام')
  await user.click(screen.getByText('انصراف'))
  expect(archive).not.toHaveBeenCalled()
  await user.click(action)
  await user.click(screen.getByText('تأیید بایگانی'))
  expect(archive).toHaveBeenCalledExactlyOnceWith('/resources/1/', { data: { version: 3 } })
  expect(action).toBeDisabled()
  await user.click(action)
  expect(archive).toHaveBeenCalledTimes(1)
  finish({})
  expect(await row.findByText('بایگانی‌شده')).toBeVisible()
  expect(row.queryByRole('button')).toBeNull()
})

it('reloads a stale resource and requires a new confirmation before archiving', async () => {
  const loadResources = vi.fn().mockResolvedValueOnce(firstPage).mockResolvedValue({
    results: [{ ...firstPage.results[0], version: 4, title: 'عنوان جدید' }],
  })
  openPage({ role: 'LIBRARIAN', loadResources })
  const archive = vi.spyOn(axiosClient, 'delete')
    .mockRejectedValueOnce({ response: { status: 409, data: { code: 'version_conflict', current_version: 4 } } })
    .mockResolvedValueOnce({})
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'بایگانی کتاب ناتمام' }))
  await user.click(screen.getByText('تأیید بایگانی'))
  expect(await screen.findByRole('alert')).toHaveTextContent('نسخهٔ منبع تغییر کرده')
  await user.click(screen.getByText('دریافت نسخهٔ جدید'))
  const next = await screen.findByRole('button', { name: 'بایگانی عنوان جدید' })
  expect(archive).toHaveBeenCalledExactlyOnceWith('/resources/1/', { data: { version: 3 } })
  await user.click(next)
  await user.click(screen.getByText('تأیید بایگانی'))
  expect(archive).toHaveBeenLastCalledWith('/resources/1/', { data: { version: 4 } })
  expect(await screen.findByText('بایگانی‌شده')).toBeVisible()
})

it('does not send an archive request without a version', async () => {
  const loadResources = () => ({ results: [{ id: 8, title: 'بدون نسخه', status: 'draft' }] })
  openPage({ role: 'ADMIN', loadResources })
  const archive = vi.spyOn(axiosClient, 'delete')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'بایگانی بدون نسخه' }))
  await user.click(screen.getByText('دریافت نسخهٔ جدید'))
  expect(archive).not.toHaveBeenCalled()
})

it('shows an archive error and keeps the resource available for retry', async () => {
  openPage({ role: 'ADMIN', loadResources: () => firstPage })
  vi.spyOn(axiosClient, 'delete').mockRejectedValue(new Error('Network failed'))
  const row = within(await screen.findByRole('row', { name: /کتاب در دسترس/ }))
  const action = row.getByRole('button', { name: 'بایگانی کتاب در دسترس' })
  await userEvent.setup().click(action)
  await userEvent.setup().click(screen.getByText('تأیید بایگانی'))
  expect(await row.findByRole('alert')).toHaveTextContent('بایگانی منبع انجام نشد')
  expect(row.getByText('منتشرشده')).toBeVisible()
  expect(action).toBeEnabled()
})

it('archives from the detail page and displays the archived status', async () => {
  openPage({ role: 'ADMIN', path: '/resources/1' })
  const archive = vi.spyOn(axiosClient, 'delete').mockResolvedValue({})
  const main = within(screen.getByRole('main'))
  await userEvent.setup().click(await main.findByRole('button', { name: 'بایگانی کتاب ناتمام' }))
  await userEvent.setup().click(screen.getByText('تأیید بایگانی'))
  expect(await main.findByText('بایگانی‌شده')).toBeVisible()
  expect(archive).toHaveBeenCalledExactlyOnceWith('/resources/1/', { data: { version: 6 } })
  expect(main.queryByRole('button', { name: 'بایگانی کتاب ناتمام' })).toBeNull()
  expect(main.queryByRole('link', { name: 'ویرایش منبع' })).toBeNull()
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

it('routes a denied manager back to the dashboard', async () => {
  openPage({ role: 'LIBRARIAN', loadResources: () => { throw { response: { status: 403 } } } })
  expect(await screen.findByRole('alert')).toHaveTextContent('اجازه مدیریت منابع را ندارید.')
  expect(screen.getByText('بازگشت به پیشخوان')).toHaveAttribute('href', '/dashboard')
  expect(screen.queryByText('تلاش دوباره')).toBeNull()
})

it.each([404, 200])('returns to page one after a missing management page (%s)', async status => {
  openPage({ role: 'ADMIN', path: '/dashboard/resources?page=9', loadResources: page => {
    if (page === 1) return firstPage
    if (status === 404) throw { response: { status } }
    return []
  } })
  await userEvent.setup().click(await screen.findByText('بازگشت به صفحه اول فهرست'))
  expect(await screen.findByText('کتاب ناتمام')).toBeVisible()
  expect(window.location.search).toBe('')
})

it('filters before pagination and offers direct editing for editable rows', async () => {
  const get = openPage({ role: 'ADMIN', path: '/dashboard/resources?page=2', loadResources: () => firstPage })
  const user = userEvent.setup()
  await user.type(await screen.findByRole('searchbox'), 'کتاب')
  await user.click(screen.getByLabelText('وضعیت انتشار'))
  await user.click(screen.getByRole('option', { name: 'پیش‌نویس' }))
  const link = await screen.findByRole('link', { name: 'ویرایش کتاب ناتمام' })
  expect(link).toHaveAttribute('href', '/dashboard/resources/1/edit')
  expect(screen.queryByRole('link', { name: 'ویرایش کتاب قدیمی' })).toBeNull()
  expect(get).toHaveBeenLastCalledWith('/resources/', expect.objectContaining({
    params: { page: 1, search: 'کتاب', status: 'draft', include_processing: true },
  }))
  await user.click(screen.getByText('صفحهٔ بعد'))
  expect(new URLSearchParams(window.location.search).get('status')).toBe('draft')
})

it('only lets an admin permanently delete a named target after explicit confirmation', async () => {
  const user = userEvent.setup()
  const remove = vi.spyOn(axiosClient, 'delete').mockResolvedValue({ status: 204 })
  const loadResources = vi.fn().mockResolvedValueOnce(firstPage).mockResolvedValue({ results: [] })
  openPage({ role: 'ADMIN', loadResources })
  const action = await screen.findByRole('button', { name: 'حذف دائمی کتاب قدیمی' })
  await user.click(action)
  expect(screen.getByRole('dialog')).toHaveTextContent('کتاب قدیمی')
  expect(screen.getByRole('dialog')).toHaveTextContent('قابل بازگشت نیست')
  await user.click(screen.getByText('انصراف'))
  expect(remove).not.toHaveBeenCalled()
  await user.click(action)
  await user.click(screen.getByText('تأیید حذف دائمی'))
  expect(remove).toHaveBeenCalledExactlyOnceWith('/resources/3/permanent/', {
    data: { version: 8, confirm: true },
  })
  expect(await screen.findByText('منبع به‌صورت دائمی حذف شد.')).toBeVisible()
  expect(screen.queryByText('کتاب قدیمی')).toBeNull()
})

it('hides permanent deletion for librarians even on archived resources', async () => {
  openPage({ role: 'LIBRARIAN', loadResources: () => firstPage })
  await screen.findByText('کتاب قدیمی')
  expect(screen.queryByRole('button', { name: /حذف دائمی/ })).toBeNull()
})

it('keeps protected resources visible and explains why deletion was blocked', async () => {
  const user = userEvent.setup()
  vi.spyOn(axiosClient, 'delete').mockRejectedValue({
    response: { status: 409, data: { code: 'resource_protected', detail: 'سابقهٔ استفاده دارد' } },
  })
  openPage({ role: 'ADMIN', loadResources: () => firstPage })
  await user.click(await screen.findByRole('button', { name: 'حذف دائمی کتاب قدیمی' }))
  await user.click(screen.getByText('تأیید حذف دائمی'))
  expect(await screen.findByRole('alert')).toHaveTextContent('سابقهٔ استفاده دارد')
  expect(screen.getByText('کتاب قدیمی')).toBeVisible()
})
