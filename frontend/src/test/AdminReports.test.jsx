import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import AdminReports from '../pages/AdminReports'
import { AuthProvider } from '../context/AuthContext'
import ManageResources from '../pages/ManageResources'
import BatchDrafts from '../components/BatchDrafts'
import App from '../App'
import axiosClient from '../api/axiosClient'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

function show(element) {
  return render(<MemoryRouter>{element}</MemoryRouter>)
}

const summary = {
  generated_at: '2026-12-29T11:24:00Z',
  current: { users_total: 90, users_active: 81, resources_total: 142, by_status: { published: 72 } },
  period: { page_views: 103, reading_starts: 34, successful_downloads: 0,
    users_registered: 12, resources_created: 5, unique_authenticated_visitors: 61 },
}

it.each(['/dashboard/reports', '/dashboard/audit-logs'])('prevents a librarian from loading %s', async path => {
  localStorage.setItem('access_token', 'test')
  window.history.replaceState({}, '', path)
  const get = vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { role: 'LIBRARIAN' } })
  render(<App />)
  expect(await screen.findByText('دسترسی به این بخش مجاز نیست')).toBeVisible()
  expect(get.mock.calls.map(([url]) => url)).toEqual(['/auth/me/'])
  expect(screen.queryByText('گزارش‌های مدیریتی')).toBeNull()
})

it('uses server metrics and preserves sort and dates across pages', async () => {
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async (url, { params }) => ({
    data: url.endsWith('summary/') ? summary
      : { next: params.page === 1 ? 'next' : null,
        results: [{ resource_id: 1, title: 'اثر ' + params.page, successful_downloads: 4, page_views: 11 }] },
  }))
  show(<AdminReports />)
  expect(await screen.findByText('اثر 1')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'پرطرفدار' })).toBeVisible()
  const ranking = () => within(screen.getByRole('table', { name: 'پرطرفدار' }))
  expect(ranking().getByRole('columnheader', { name: 'بازدید' })).toHaveAttribute('aria-sort', 'descending')
  const stats = within(screen.getByRole('region', { name: 'آمار کتابخانه' }))
  for (const value of ['۹۰', '۱۴۲', '۱۰۳', '۳۴', '۰', '۸۱ کاربر فعال', '۷۲ عنوان منتشرشده', '۱۲ ثبت‌نام جدید']) {
    expect(stats.getByText(value)).toBeVisible()
  }
  fireEvent.click(screen.getByLabelText('مرتب‌سازی منابع'))
  fireEvent.click(screen.getByRole('option', { name: 'بیشترین دانلود موفق' }))
  fireEvent.click(await screen.findByText('بعدی'))
  expect(await screen.findByText('اثر 2')).toBeVisible()
  expect(ranking().getByRole('columnheader', { name: 'دانلود موفق' })).toHaveAttribute('aria-sort', 'descending')
  expect(get.mock.calls.filter(([url]) => url.endsWith('summary/'))).toHaveLength(1)
  expect(get).toHaveBeenCalledWith('/admin/reports/popular-resources/', expect.objectContaining({
    params: expect.objectContaining({ page: 2, ordering: '-successful_downloads', date_from: get.mock.calls[0][1].params.date_from }),
  }))
})

it('keeps real totals visible when the popularity endpoint fails and retries only that list', async () => {
  let failed = true
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async url => {
    if (url.endsWith('summary/')) return { data: summary }
    if (failed) throw { response: { status: 500 } }
    return { data: { results: [] } }
  })
  show(<AdminReports />)
  expect(await screen.findByRole('alert')).toHaveTextContent('فهرست پرطرفدار')
  expect(screen.getByText('۱۰۳')).toBeVisible()
  failed = false
  fireEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }))
  expect(await screen.findByText('در این بازه موردی پیدا نشد.')).toBeVisible()
  expect(get.mock.calls.filter(([url]) => url.endsWith('summary/'))).toHaveLength(1)
})

it('never presents missing counters as zero and requests the summary again for a new period', async () => {
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async url => ({
    data: url.endsWith('summary/') ? { current: {}, period: {} } : { results: [] },
  }))
  show(<AdminReports />)
  expect(await screen.findByRole('alert')).toHaveTextContent('دریافت آمار')
  expect(screen.queryByRole('region', { name: 'آمار کتابخانه' })).toBeNull()
  get.mockImplementation(async url => ({ data: url.endsWith('summary/') ? summary : { results: [] } }))
  fireEvent.click(screen.getByText('امروز'))
  fireEvent.click(screen.getByText('اعمال فیلتر'))
  expect(await screen.findByText('۱۰۳')).toBeVisible()
  const { params } = get.mock.calls.findLast(([url]) => url.endsWith('summary/'))[1]
  expect(params).toEqual({ date_from: params.date_to, date_to: expect.any(String) })
})

function chooseDate(label, year, month, day) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + label) }))
  const picker = within(screen.getByRole('dialog', { name: 'تقویم ' + label }))
  expect(picker.queryByLabelText('ساعت')).toBeNull()
  fireEvent.change(picker.getByLabelText('سال شمسی'), { target: { value: year } })
  fireEvent.change(picker.getByLabelText('ماه شمسی'), { target: { value: month } })
  fireEvent.click(picker.getByLabelText(day))
  fireEvent.click(picker.getByRole('button', { name: 'انتخاب تاریخ' }))
}

it.each([false, true])('selects Persian report dates and submits the corresponding calendar days (audit=%s)', async audit => {
  const get = vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { results: [], ...summary } })
  show(<AdminReports audit={audit} />)
  await screen.findByText('در این بازه موردی پیدا نشد.')
  const apply = screen.getByText('اعمال فیلتر')
  chooseDate('تاریخ شروع', '1404', '1', '۱ فروردین ۱۴۰۴')
  chooseDate('تاریخ پایان', '1403', '12', '۳۰ اسفند ۱۴۰۳')
  expect(apply).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent('تاریخ پایان قبل از شروع است.')
  chooseDate('تاریخ شروع', '1403', '12', '۳۰ اسفند ۱۴۰۳')
  expect(apply).toBeEnabled()
  chooseDate('تاریخ پایان', '1404', '1', '۱ فروردین ۱۴۰۴')
  expect(screen.getByText('۳۰ اسفند ۱۴۰۳')).toBeVisible()
  expect(screen.getByText('۱ فروردین ۱۴۰۴')).toBeVisible()
  fireEvent.click(screen.getByText('۱ فروردین ۱۴۰۴'))
  fireEvent.click(screen.getByLabelText('ماه بعد'))
  fireEvent.click(screen.getByLabelText('بستن تقویم'))
  expect(screen.getByText('۱ فروردین ۱۴۰۴')).toBeVisible()
  get.mockClear()
  fireEvent.click(apply)
  await waitFor(() => expect(get).toHaveBeenCalledTimes(audit ? 1 : 2))
  for (const [, { params }] of get.mock.calls) {
    expect(params).toMatchObject({ date_from: '2025-03-20', date_to: '2025-03-21' })
  }
})

it('displays the editor and previous version for a file replacement', async () => {
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { results: [{
    id: 24, actor_id: 5, actor_username: 'library_editor', previous_version: 17,
    target_entity: 'digital_resources', target_id: 42, action_type: 'resource.file_replaced',
    result: 'success', created_at: '2026-12-29T11:24:00Z',
  }] } })
  show(<AdminReports audit />)
  await screen.findByText('جایگزینی فایل منبع', { selector: 'bdi' })
  expect(screen.getByText(/library_editor/)).toBeVisible()
  expect(screen.getByText('نسخهٔ قبلی').nextElementSibling).toHaveTextContent('۱۷')
})

it('keeps the Jalali date and Tehran clock separate across midnight in audit rows', async () => {
  const event = {
    actor_id: 2, action_type: 'resource.archived', target_id: 11, target_entity: 'digital_resources',
  }
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { count: 2, results: [
    { ...event, id: 2, created_at: '2026-12-31T20:31:00Z', result: 'success' },
    { ...event, id: 1, created_at: '2026-12-31T20:29:00Z', result: 'failure',
      action_type: 'permission.revoke', target_entity: 'custom_permissions' },
  ] } })
  show(<AdminReports audit />)
  const table = await screen.findByRole('table', { name: 'رویدادهای ثبت‌شده' })
  expect(screen.getByText('۲ رویداد')).toBeVisible()
  const [, latest, earlier] = within(table).getAllByRole('row')
  expect(within(latest).getByText('۱۴۰۵/۱۰/۱۱')).toHaveAttribute('dir', 'ltr')
  expect(within(latest).getByText('۰۰:۰۱').closest('time')).toHaveAttribute('datetime', '2026-12-31T20:31:00Z')
  expect(within(latest).getByText('کاربر ۲')).toBeVisible()
  expect(within(latest).getByText('موفق')).toBeVisible()
  expect(within(earlier).getByText('۱۴۰۵/۱۰/۱۰')).toBeVisible()
  expect(within(earlier).getByText('۲۳:۵۹')).toBeVisible()
  expect(within(earlier).getByText('مجوز')).toBeVisible()
  expect(within(earlier).getByText('ناموفق')).toBeVisible()
})

it('labels account and subscription events in Persian and preserves unknown action codes', async () => {
  const event = { actor_id: 2, created_at: '2026-12-29T11:24:00Z', result: 'success', target_id: 1 }
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { count: 3, results: [
    { ...event, id: 3, action_type: 'user.role.change', target_entity: 'users' },
    { ...event, id: 2, action_type: 'subscription.activate', target_entity: 'user_subscriptions' },
    { ...event, id: 1, action_type: 'other.action', target_entity: 'other_entity' },
  ] } })
  show(<AdminReports audit />)
  const table = within(await screen.findByRole('table'))
  expect(table.getByText('تغییر نقش کاربر')).toBeVisible()
  expect(table.getByText('فعال‌سازی اشتراک')).toBeVisible()
  expect(table.getByText('اشتراک')).toBeVisible()
  expect(table.getByText('other.action')).toBeVisible()
})

it('shows a single numeric date for a one-day audit filter even without events', async () => {
  vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { count: 0, results: [] } })
  show(<AdminReports audit />)
  await screen.findByText('در این بازه موردی پیدا نشد.')
  fireEvent.click(screen.getByText('امروز'))
  fireEvent.click(screen.getByText('اعمال فیلتر'))
  await screen.findByText('در این بازه موردی پیدا نشد.')
  const dates = screen.getAllByText(/^[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}$/, { selector: 'time' })
  expect(dates).toHaveLength(1)
  expect(dates[0]).toHaveAttribute('dir', 'ltr')
})

it('filters audit rows by actor and action and never renders arbitrary event payloads', async () => {
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async url => ({
    data: { results: url === '/admin/users/' ? [{ username: 'operator', id: 8 }] : [{
      id: 1, action_type: 'resource.archived', created_at: '2026-12-29T11:24:00Z', result: 'success',
      target_id: 4, actor_id: 8, target_entity: 'digital_resources', details: 'private-value',
    }] },
  }))
  show(<AdminReports audit />)
  await screen.findByText('بایگانی منبع', { selector: 'bdi' })
  expect(screen.queryByText('private-value')).toBeNull()
  fireEvent.change(screen.getByLabelText('عامل عملیات'), { target: { value: 'op' } })
  fireEvent.click(await screen.findByText('operator'))
  fireEvent.click(screen.getByLabelText('نوع عملیات'))
  fireEvent.click(screen.getByRole('option', { name: 'بایگانی منبع' }))
  fireEvent.click(screen.getByText('اعمال فیلتر'))
  await waitFor(() => expect(get).toHaveBeenLastCalledWith('/admin/audit-logs/', expect.objectContaining({
    params: expect.objectContaining({ actor_id: 8, action_type: 'resource.archived', page: 1 }),
  })))
})

it('shows a permission error without the report or a retry button', async () => {
  vi.spyOn(axiosClient, 'get').mockRejectedValue({ response: { status: 403 } })
  show(<AdminReports />)
  expect(await screen.findByRole('alert')).toHaveTextContent('اجازه مشاهده')
  expect(screen.queryByText('کل منابع')).toBeNull()
})

it('filters processing in the list and submits only the current failed attempt', async () => {
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async url => ({
    data: url === '/categories/' ? [] : { results: [{ id: 7, title: 'مثال', status: 'published',
      processing: { status: 'failed', error_message: 'خطای استخراج', can_retry: true, attempt_id: 'current' } }] },
  }))
  const post = vi.spyOn(axiosClient, 'post').mockRejectedValueOnce({ response: { status: 409 } })
  show(<AuthProvider><ManageResources /></AuthProvider>)
  await screen.findByText('خطای استخراج')
  fireEvent.click(screen.getByLabelText('وضعیت پردازش'))
  fireEvent.click(screen.getByRole('option', { name: 'ناموفق' }))
  fireEvent.click(await screen.findByLabelText('تلاش مجدد برای مثال'))
  expect(await screen.findByRole('status')).toHaveTextContent('وضعیت فایل تغییر')
  expect(post).toHaveBeenCalledWith('/resources/7/processing/retry/', { attempt_id: 'current' }, expect.anything())
  expect(get).toHaveBeenCalledWith('/resources/', expect.objectContaining({
    params: expect.objectContaining({ include_processing: true, processing_status: 'failed', page: 1 }),
  }))
  expect(get.mock.calls.some(([url]) => url.includes('/processing/'))).toBe(false)
})

it('keeps individual draft results and never resends successful rows', async () => {
  const post = vi.spyOn(axiosClient, 'post').mockRejectedValueOnce({ response: { status: 409 } })
    .mockResolvedValueOnce({ data: { id: 77 } })
  show(<BatchDrafts refresh={vi.fn()} />)
  fireEvent.click(screen.getByText('ثبت گروهی پیش‌نویس‌ها'))
  const files = ['bad.txt', 'old.pdf', 'new.epub'].map(name => new File(['content'], name))
  fireEvent.change(screen.getByLabelText('فایل‌های PDF و EPUB'), { target: { files } })
  fireEvent.click(screen.getByText('ثبت فایل‌های معتبر'))
  expect(await screen.findByText('ثبت شد · ویرایش')).toHaveAttribute('href', '/dashboard/resources/77/edit')
  expect(screen.getByText('این فایل قبلاً ثبت شده است.')).toBeVisible()
  expect(screen.getByText('ثبت فایل‌های معتبر')).toBeDisabled()
  expect(post).toHaveBeenCalledTimes(2)
})

it('confirms just the similar draft without resending the successful row', async () => {
  const post = vi.spyOn(axiosClient, 'post')
    .mockRejectedValueOnce({ response: { status: 409, data: { code: 'similar_resource', matches: ['title'] } } })
    .mockResolvedValueOnce({ data: { id: 12 } }).mockResolvedValueOnce({ data: { id: 13 } })
  show(<BatchDrafts refresh={vi.fn()} />)
  fireEvent.click(screen.getByText('ثبت گروهی پیش‌نویس‌ها'))
  const files = ['old.pdf', 'new.pdf'].map(name => new File(['content'], name))
  fireEvent.change(screen.getByLabelText('فایل‌های PDF و EPUB'), { target: { files } })
  fireEvent.click(screen.getByText('ثبت فایل‌های معتبر'))
  await screen.findByText('ثبت شد · ویرایش')
  fireEvent.click(screen.getByText('تأیید و ثبت این ردیف'))
  await waitFor(() => expect(screen.getAllByText('ثبت شد · ویرایش')).toHaveLength(2))
  expect(post).toHaveBeenCalledTimes(3)
  expect(post.mock.calls[2][1].get('file_path')).toBe(files[0])
  expect(post.mock.calls[2][1].get('confirm_similar')).toBe('true')
})
