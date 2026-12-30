import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import client from '../api/axiosClient'

const user = { id: 21, username: 'test', first_name: 'مهتاب', last_name: 'کریمی', role: 'MEMBER', avatar: 'data:image/jpeg;base64,YQ==' }
const first = {
  id: 7, title: 'مزرعه حیوانات', file_type: 'pdf', authors: ['جورج اورول'],
  online_read: true, download: false, via_plan: false, file_available: true,
}
const second = { ...first, title: 'شب‌های روشن', id: 8, online_read: false, download: true }
const summary = {
  subscription: { title: 'عضویت فصل', days_remaining: 3, status: 'active', end_date: '2027-01-02T12:00:00Z' },
  counts: { all: 2, online_read: 1, download: 1 }, page: 1, pages: 1, matched: 2, results: [first, second],
}
function openLibrary(respond = () => summary, role = 'MEMBER') {
  localStorage.setItem('access_token', 'test')
  window.history.replaceState({}, '', '/my-library')
  const get = vi.spyOn(client, 'get').mockImplementation(async (path, config) => {
    if (path === '/auth/me/') return { data: { ...user, role } }
    if (path !== '/auth/me/library/') throw new Error('Unexpected request')
    return { data: await respond(config.params) }
  })
  render(<App />)
  return get
}
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

it('shows overlapping grant terms in Tehran time without changing the available actions', async () => {
  const start_date = '2026-03-20T20:30:00Z'
  const grants = [
    { source: 'group', scope: 'collection', operations: ['online_read'], start_date, end_date: '2026-03-21T20:30:00Z' },
    { source: 'direct', scope: 'resource', operations: ['view_metadata'], start_date, end_date: null },
  ]
  openLibrary(() => ({ ...summary, results: [{ ...first, grants }] }))
  const article = within(await screen.findByRole('article'))
  const trigger = article.getByText('نزدیک‌ترین انقضا · ۲ فروردین ۱۴۰۵')
  fireEvent.click(trigger)
  expect(article.getByText('گروهی · مجموعه')).toBeVisible()
  expect(article.getByText('۲ فروردین ۱۴۰۵، ساعت ۰۰:۰۰')).toBeVisible()
  expect(article.getByText('بدون تاریخ انقضا')).toBeVisible()
  expect(article.queryByRole('button', { name: 'دانلود' })).toBeNull()
  expect(location.pathname).toBe('/my-library')
})

it('rechecks revoked grants on return to the tab without losing the selected filters', async () => {
  const respond = vi.fn().mockReturnValueOnce(summary).mockReturnValue({
    ...summary, results: [], counts: { all: 0, online_read: 0, download: 0 },
  })
  openLibrary(respond)
  await screen.findAllByRole('article')
  fireEvent(document, new Event('visibilitychange'))
  expect(await screen.findByText('قفسه‌ات هنوز خالی است.')).toBeVisible()
  expect(respond.mock.calls[1][0]).toEqual(respond.mock.calls[0][0])
})

it('refreshes at the grant deadline using the server clock and removes expired actions', async () => {
  const grant = { source: 'direct', scope: 'resource', operations: ['online_read'],
    start_date: '2026-03-20T10:00:00Z', end_date: '2026-03-21T10:00:02Z' }
  const respond = vi.fn().mockReturnValueOnce({
    ...summary, subscription: null, server_time: '2026-03-21T10:00:00Z', results: [{ ...first, grants: [grant] }],
  }).mockReturnValue({ ...summary, subscription: null, results: [], counts: { all: 0, online_read: 0, download: 0 } })
  openLibrary(respond)
  expect(await screen.findByText('اعتبار تا ۱ فروردین ۱۴۰۵')).toBeVisible()
  expect(await screen.findByText('قفسه‌ات هنوز خالی است.', {}, { timeout: 5000 })).toBeVisible()
  expect(respond).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('link', { name: 'مطالعه آنلاین' })).toBeNull()
}, 8000)

it('links the signed-in user to their shelf, profile and subscription, and respects independent actions', async () => {
  openLibrary()
  expect(await screen.findByText('عضویت فصل')).toBeVisible()
  const plan = screen.getByRole('link', { name: /عضویت فصل/ })
  expect(plan).toHaveTextContent('۳ روز مانده')
  expect(plan).toHaveAttribute('href', '/subscriptions')
  expect(within(screen.getByRole('main')).getByRole('link', { name: 'پروفایل من' })).toHaveAttribute('href', '/my-library/profile')
  const [read, download] = screen.getAllByRole('article').map(element => within(element))
  expect(read.getByRole('link', { name: 'مطالعه آنلاین' })).toHaveAttribute('href', '/resources/7/read')
  expect(read.queryByRole('button', { name: 'دانلود' })).toBeNull()
  expect(download.getByRole('button', { name: 'دانلود' })).toBeVisible()
  expect(download.queryByRole('link', { name: 'مطالعه آنلاین' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /باز کردن منو/ }))
  const menu = screen.getByRole('navigation', { name: 'ناوبری اصلی' })
  expect(within(menu).getByRole('link', { name: 'کتابخانه من' })).toHaveAttribute('href', '/my-library')
})

it('keeps the identity in the account panel and marks only the current destination', async () => {
  const get = openLibrary()
  await screen.findByText('عضویت فصل')
  const hero = screen.getByRole('heading', { level: 1, name: 'کتابخانه من' }).closest('header')
  expect(hero).toHaveTextContent('سلام، مهتاب')
  expect(hero.querySelector('img, a')).toBeNull()
  const account = screen.getByRole('complementary', { name: 'حساب کاربری' })
  expect(account.querySelector('img')).toHaveAttribute('src', user.avatar)
  expect(account).toHaveTextContent('مهتاب کریمی')
  const links = () => within(screen.getByRole('navigation', { name: 'ناوبری حساب کاربری' }))
  const active = name => expect(links().getByRole('link', { current: 'page' })).toHaveTextContent(name)
  active('کتابخانه من')
  fireEvent.click(links().getByText('پروفایل من'))
  await screen.findByLabelText('نام خانوادگی')
  active('پروفایل من')
  get.mockImplementation(async path => ({ data: path === '/subscriptions/me/' ? { has_subscription: false } : { results: [] } }))
  fireEvent.click(links().getByText('اشتراک من'))
  await screen.findByText('اشتراکی برای حساب شما ثبت نشده است.')
  active('اشتراک من')
})

it('filters and searches on the server, resets the page and ignores stale responses', async () => {
  let release
  const get = openLibrary(({ access, search }) => {
    if (search) return { ...summary, results: [], matched: 0 }
    if (access === 'download') return new Promise(resolve => { release = resolve })
    return summary
  }, 'LIBRARIAN')
  fireEvent.click(await screen.findByRole('button', { name: /قابل دانلود/ }))
  await waitFor(() => expect(release).toBeDefined())
  const input = screen.getByLabelText('جست‌وجوی کتاب یا نویسنده')
  fireEvent.change(input, { target: { value: '  سفر ' } })
  fireEvent.submit(screen.getByRole('search'))
  expect(await screen.findByText('کتابی با این شرایط پیدا نشد.')).toBeVisible()
  expect(get).toHaveBeenLastCalledWith('/auth/me/library/', expect.objectContaining({
    params: { access: 'download', search: 'سفر', page: 1 },
  }))
  release(summary)
  await waitFor(() => expect(screen.queryByRole('article')).toBeNull())
  fireEvent.click(screen.getByText('نمایش همه کتاب‌ها'))
  expect(await screen.findAllByRole('article')).toHaveLength(2)
})

it('shows missing files without actions and supports pagination', async () => {
  openLibrary(({ page }) => ({ ...summary, pages: 2, page,
    results: page === 1 ? [{ ...first, file_available: false }] : [second] }))
  expect(await screen.findByText('فایل فعلاً در دسترس نیست.')).toBeVisible()
  expect(screen.queryByRole('link', { name: 'مطالعه آنلاین' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'صفحه بعدی' }))
  expect(await screen.findByText('۲ از ۲')).toBeVisible()
  expect(screen.getByRole('button', { name: 'صفحه بعدی' })).toBeDisabled()
})

it('distinguishes an error from an empty shelf and allows retry', async () => {
  const respond = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
    ...summary, subscription: null, counts: { all: 0, online_read: 0, download: 0 }, matched: 0, results: [],
  })
  openLibrary(respond)
  expect(await screen.findByRole('alert')).toHaveTextContent('دریافت کتابخانه ممکن نشد.')
  fireEvent.click(screen.getByText('تلاش دوباره'))
  expect(await screen.findByText('قفسه‌ات هنوز خالی است.')).toBeVisible()
  expect(screen.getByText('بدون اشتراک فعال')).toBeVisible()
})

it('does not request shelf data for guests', async () => {
  window.history.replaceState({}, '', '/my-library')
  const get = vi.spyOn(client, 'get')
  render(<App />)
  await waitFor(() => expect(window.location.pathname).toBe('/login'))
  expect(get).not.toHaveBeenCalled()
})

it('returns from details to the filtered library instead of the catalog', async () => {
  const get = openLibrary()
  await screen.findAllByRole('article')
  fireEvent.click(screen.getByRole('button', { name: /قابل دانلود/ }))
  const details = await screen.findByRole('link', { name: /شب‌های روشن/ })
  get.mockResolvedValueOnce({ data: { ...second, authors: [], access_policy: 'members' } })
  fireEvent.click(details)
  const back = await screen.findByRole('link', { name: 'بازگشت به کتابخانه من' })
  expect(back).toHaveAttribute('href', '/my-library?access=download')
  fireEvent.click(back)
  expect(await screen.findByRole('button', { name: /قابل دانلود/ })).toHaveAttribute('aria-pressed', 'true')
})
