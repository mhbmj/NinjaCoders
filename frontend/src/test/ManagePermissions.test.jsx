import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import client from '../api/axiosClient'
import toast from 'react-hot-toast'
import ManagePermissions from '../pages/ManagePermissions'

afterEach(() => vi.restoreAllMocks())

const endpoint = '/admin/permissions/'
const permission = {
  id: 5, user_id: 1, resource_id: 2, is_active: true,
  start_date: '2025-01-01T10:00:00Z', permission_type: 'download',
}

function setup(list = []) {
  vi.spyOn(toast, 'success').mockReturnValue('success')
  const sources = {
    '/admin/users/': [{ id: 1, username: 'sara' }],
    '/resources/': [{ id: 2, title: 'کتاب' }],
    '/admin/groups/': [{ id: 3, name: 'استادان' }],
    '/collections/': [{ id: 4, title: 'علمی' }],
  }
  vi.spyOn(client, 'get').mockImplementation(async path => {
    if (path === endpoint && list instanceof Error) throw list
    return { data: sources[path] ?? { results: list } }
  })
  const post = vi.spyOn(client, 'post').mockResolvedValue({ data: {} })
  render(<ManagePermissions />)
  return post
}

const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = text => fireEvent.click(screen.getByText(text))
function choose(label, name) {
  fireEvent.click(screen.getByLabelText(label))
  fireEvent.click(screen.getByRole('option', { name }))
}
function setDate(label, month, day, time = '12:00') {
  fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + label) }))
  const calendar = within(screen.getByRole('dialog'))
  change('سال شمسی', '1408')
  change('ماه شمسی', month)
  fireEvent.click(calendar.getByRole('button', { name: day }))
  change('ساعت', time)
  fireEvent.click(calendar.getByRole('button', { name: 'انتخاب تاریخ و ساعت' }))
}

async function fill() {
  await waitFor(() => expect(screen.getByLabelText('انتخاب کاربر')).toBeEnabled())
  choose('انتخاب کاربر', 'sara (#1)')
  choose('انتخاب منبع', 'کتاب (#2)')
  choose('نوع مجوز', 'دانلود')
}

it('opens fixed choices below the field even near the bottom and supports keyboard selection', async () => {
  setup()
  await screen.findByText('هنوز مجوزی ثبت نشده است.')
  const input = screen.getByLabelText('نوع مجوز')
  expect(input).toHaveAttribute('readonly')
  const bottom = window.innerHeight - 100
  vi.spyOn(input, 'getBoundingClientRect').mockReturnValue({ top: bottom - 46, bottom, left: 10, width: 240 })
  fireEvent.keyDown(input, { key: ' ' })
  expect(screen.getByRole('listbox')).toHaveStyle({ top: (bottom + 6) + 'px' })
  expect(screen.getByRole('listbox').style.transform).toBe('')
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(input).toHaveValue('پیش‌نمایش')
  expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true')
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('submits several operations in one request and allows removing just one', async () => {
  const post = setup()
  await fill()
  fireEvent.click(screen.getByRole('option', { name: 'مطالعهٔ آنلاین' }))
  fireEvent.click(screen.getByRole('option', { name: 'پیش‌نمایش' }))
  expect(screen.getAllByRole('option', { selected: true })).toHaveLength(3)
  fireEvent.keyDown(screen.getByLabelText('نوع مجوز'), { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: 'حذف انتخاب پیش‌نمایش' }))
  click('اعطای مجوز')
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('۲ مجوز ثبت شد.'))
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith(endpoint, {
    user_id: 1, resource_id: 2, permission_types: ['download', 'online_read'],
    start_date: expect.any(String), end_date: null,
  })
})

it('keeps the selection and identifies the operation that prevents a batch grant', async () => {
  setup().mockRejectedValueOnce({ response: { status: 409, data: {
    code: 'duplicate_permission', conflicts: ['download'],
  } } })
  await fill()
  fireEvent.click(screen.getByRole('option', { name: 'پیش‌نمایش' }))
  fireEvent.blur(screen.getByLabelText('نوع مجوز'))
  click('اعطای مجوز')
  expect(await screen.findByRole('alert')).toHaveTextContent('دانلود')
  expect(screen.getByLabelText('نوع مجوز')).toHaveValue('دانلود، پیش‌نمایش')
})

it('only submits selected IDs, never the typed search term', async () => {
  const post = setup()
  await waitFor(() => expect(screen.getByLabelText('انتخاب کاربر')).toBeEnabled())
  change('انتخاب کاربر', 'sara')
  expect(screen.getByRole('option', { name: 'sara (#1)' })).toBeVisible()
  fireEvent.blur(screen.getByRole('combobox', { name: 'انتخاب کاربر' }))
  choose('انتخاب منبع', 'کتاب (#2)')
  choose('نوع مجوز', 'دانلود')
  click('اعطای مجوز')
  expect(screen.getByLabelText('انتخاب کاربر')).toHaveAccessibleDescription('لطفاً کاربر را انتخاب کنید.')
  expect(post).not.toHaveBeenCalled()
})

it('grants an individual resource permission with no expiry', async () => {
  const post = setup()
  await fill()
  expect(screen.getByText('هنوز مجوزی ثبت نشده است.')).toBeVisible()
  click('اعطای مجوز')
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('مجوز ثبت شد.'))
  expect(screen.queryByText('مجوز ثبت شد.')).toBeNull()
  expect(post).toHaveBeenCalledWith(endpoint, {
    user_id: 1, resource_id: 2, permission_type: 'download', start_date: expect.any(String), end_date: null,
  })
})

it('discards previous IDs when switching to a group and collection', async () => {
  const post = setup()
  await fill()
  fireEvent.blur(screen.getByLabelText('نوع مجوز'))
  fireEvent.click(screen.getByRole('button', { name: 'حذف انتخاب دانلود' }))
  choose('دریافت‌کننده', 'گروه')
  choose('محدودهٔ دسترسی', 'مجموعه')
  await waitFor(() => expect(screen.getByLabelText('انتخاب گروه')).toBeEnabled())
  choose('انتخاب گروه', 'استادان (#3)')
  choose('انتخاب مجموعه', 'علمی (#4)')
  choose('نوع مجوز', 'مطالعهٔ آنلاین')
  setDate('شروع اعتبار', '10', '۱۲ دی ۱۴۰۸')
  setDate('پایان اعتبار', '11', '۱۳ بهمن ۱۴۰۸')
  click('اعطای مجوز')
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('مجوز ثبت شد.'))
  expect(post).toHaveBeenCalledWith(endpoint, {
    group_id: 3, collection_id: 4, permission_type: 'online_read',
    start_date: new Date('2030-01-01T12:00').toISOString(), end_date: new Date('2030-02-01T12:00').toISOString(),
  })
})

it('rejects equal start and end times', async () => {
  const post = setup()
  await fill()
  setDate('شروع اعتبار', '10', '۱۲ دی ۱۴۰۸')
  setDate('پایان اعتبار', '10', '۱۲ دی ۱۴۰۸')
  click('اعطای مجوز')
  expect(screen.getByRole('alert')).toHaveTextContent('بعد از شروع')
  expect(post).not.toHaveBeenCalled()
})

it('keeps form values on duplicate conflicts', async () => {
  setup().mockRejectedValueOnce({ response: { status: 409 } })
  await fill()
  click('اعطای مجوز')
  expect(await screen.findByRole('alert')).toHaveTextContent('قبلاً ثبت')
  expect(screen.getByLabelText('انتخاب کاربر')).toHaveValue('sara (#1)')
})

it('revokes only after confirmation and refreshes the list', async () => {
  const list = [permission]
  const post = setup(list)
  fireEvent.click(await screen.findByRole('button', { name: /دانلود.*فعال/ }))
  click('لغو مجوز')
  click('انصراف')
  expect(post).not.toHaveBeenCalled()
  click('لغو مجوز')
  list.length = 0
  click('تأیید لغو')
  await screen.findByText('هنوز مجوزی ثبت نشده است.')
  expect(post).toHaveBeenCalledWith(endpoint + '5/revoke/')
})

it('keeps the expanded row and shows the actual revoker and Tehran time after confirmation', async () => {
  const post = setup([permission])
  post.mockResolvedValueOnce({ data: {
    ...permission, is_active: false, status: 'revoked', granted_by: { username: 'admin1' },
    revoked_at: '2026-12-29T10:00:00Z', revoked_by: { username: 'admin2' },
  } })
  const trigger = await screen.findByRole('button', { name: /دانلود.*فعال/ })
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText('لغو مجوز')).toBeNull()
  fireEvent.click(trigger)
  click('لغو مجوز')
  click('تأیید لغو')
  await screen.findByText('لغوشده')
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText('admin1')).toBeVisible()
  expect(screen.getByText('admin2')).toBeVisible()
  expect(screen.getByText('زمان لغو').nextElementSibling).toHaveTextContent('۱۳:۳۰')
  expect(screen.queryByText('لغو مجوز')).toBeNull()
  expect(toast.success).toHaveBeenCalledWith('مجوز «دانلود» لغو شد.')
  fireEvent.click(trigger)
  expect(screen.queryByText('admin2')).toBeNull()
})

it('shows group and collection details without guessing the revoking administrator', async () => {
  setup([{ ...permission, group: { id: 8, name: 'استادان' }, collection: { id: 7, title: 'علوم' },
    revoked_at: '2026-12-29T10:00:00Z', granted_by: { username: 'issuer' }, created_at: permission.start_date }])
  const trigger = await screen.findByRole('button', { name: /استادان.*علوم.*لغوشده/ })
  fireEvent.click(trigger)
  expect(screen.getByText('ثبت نشده')).toBeVisible()
  expect(screen.getAllByText('issuer')).toHaveLength(1)
  expect(screen.getByText('بدون انقضا')).toBeVisible()
})

it('does not offer revocation on expired permissions', async () => {
  setup([{ ...permission, end_date: '2025-02-01T00:00:00Z' }])
  await screen.findByText(/منقضی/)
  expect(screen.queryByText('لغو مجوز')).toBeNull()
})

it('explains forbidden responses', async () => {
  setup(Object.assign(new Error(), { response: { status: 403 } }))
  expect(await screen.findByRole('alert')).toHaveTextContent('اجازهٔ مدیریت مجوزها را ندارید')
})

it('handles leap Esfand and rolls over to Farvardin without saving a dismissed selection', async () => {
  setup()
  await fill()
  fireEvent.click(screen.getByRole('button', { name: 'شروع اعتبار' }))
  change('سال شمسی', '1403')
  change('ماه شمسی', '12')
  fireEvent.click(screen.getByLabelText('۳۰ اسفند ۱۴۰۳'))
  fireEvent.click(screen.getByLabelText('ماه بعد'))
  expect(screen.getByLabelText('۱ فروردین ۱۴۰۴')).toBeVisible()
  change('ماه شمسی', '12')
  expect(screen.queryByLabelText('۳۰ اسفند ۱۴۰۴')).toBeNull()
  fireEvent.click(screen.getByLabelText('بستن تقویم'))
  expect(screen.queryByLabelText('پاک کردن شروع اعتبار')).toBeNull()
})

it('clears the selected expiration before submitting', async () => {
  const post = setup()
  await fill()
  setDate('پایان اعتبار', '10', '۱۲ دی ۱۴۰۸')
  fireEvent.click(screen.getByLabelText('پاک کردن پایان اعتبار'))
  click('اعطای مجوز')
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('مجوز ثبت شد.'))
  expect(post).toHaveBeenCalledWith(endpoint, expect.objectContaining({ end_date: null }))
})

it('marks a reversed time on the end field and clears it after correction', async () => {
  const post = setup()
  await fill()
  setDate('شروع اعتبار', '10', '۱۲ دی ۱۴۰۸')
  setDate('پایان اعتبار', '10', '۱۲ دی ۱۴۰۸', '11:59')
  const end = screen.getByRole('button', { name: /^پایان اعتبار/ })
  expect(end).toHaveClass('glass-field-invalid')
  expect(end).toHaveAccessibleDescription(/بعد از شروع/)
  expect(screen.getByRole('button', { name: /^شروع اعتبار/ })).toHaveAttribute('aria-invalid', 'false')
  click('اعطای مجوز')
  expect(post).not.toHaveBeenCalled()
  setDate('پایان اعتبار', '10', '۱۲ دی ۱۴۰۸', '12:01')
  expect(end).not.toHaveClass('glass-field-invalid')
  expect(screen.queryByRole('alert')).toBeNull()
  click('اعطای مجوز')
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('مجوز ثبت شد.'))
  expect(post).toHaveBeenCalledTimes(1)
})

it('rejects a past expiry when start defaults to now', async () => {
  const post = setup()
  await fill()
  fireEvent.click(screen.getByLabelText('پایان اعتبار'))
  change('سال شمسی', '1400')
  change('ماه شمسی', '1')
  fireEvent.click(screen.getByLabelText('۱ فروردین ۱۴۰۰'))
  fireEvent.click(within(screen.getByRole('dialog')).getByText('انتخاب تاریخ و ساعت'))
  click('اعطای مجوز')
  expect(screen.getByRole('alert')).toHaveTextContent('آینده')
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByLabelText('پاک کردن پایان اعتبار'))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('requires a day after changing months and a complete time', async () => {
  setup()
  await fill()
  fireEvent.click(screen.getByLabelText('شروع اعتبار'))
  fireEvent.click(screen.getByLabelText('ماه بعد'))
  const apply = within(screen.getByRole('dialog')).getByText('انتخاب تاریخ و ساعت')
  fireEvent.click(apply)
  expect(screen.getByLabelText('روز ماه')).toHaveAccessibleDescription(/یک روز/)
  click('امروز')
  change('ساعت', '')
  fireEvent.click(apply)
  expect(screen.getByLabelText('ساعت')).toHaveClass('glass-field-invalid')
  expect(screen.getByLabelText('ساعت')).toHaveAccessibleDescription(/دقیقه/)
  change('ساعت', '00:00')
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(apply)
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('maps server date errors to their own fields in Persian', async () => {
  const post = setup().mockRejectedValueOnce({ response: { status: 400, data: { errors: {
    start_date: ['Invalid date'], end_date: ['تاریخ پایان نامعتبر است.'],
  } } } })
  await fill()
  click('اعطای مجوز')
  await screen.findByText('تاریخ پایان نامعتبر است.')
  expect(screen.getByLabelText('شروع اعتبار')).toHaveAccessibleDescription(/شروع اعتبار معتبر نیست/)
  expect(screen.getByLabelText('پایان اعتبار')).toHaveAccessibleDescription('تاریخ پایان نامعتبر است.')
  setDate('شروع اعتبار', '10', '۱۲ دی ۱۴۰۸')
  expect(screen.getByRole('alert')).toHaveTextContent('تاریخ پایان نامعتبر است.')
  expect(post).toHaveBeenCalledTimes(1)
})

it('marks missing selections and clears only the corrected field', async () => {
  const post = setup()
  await waitFor(() => expect(screen.getByLabelText('انتخاب کاربر')).toBeEnabled())
  click('اعطای مجوز')
  expect(post).not.toHaveBeenCalled()
  expect(screen.getAllByRole('alert')).toHaveLength(3)
  expect(screen.getByLabelText('انتخاب کاربر')).toHaveFocus()
  expect(screen.getByLabelText('انتخاب منبع')).toHaveClass('glass-field-invalid')
  expect(screen.getByLabelText('نوع مجوز')).toHaveAccessibleDescription('لطفاً نوع مجوز را انتخاب کنید.')
  choose('انتخاب کاربر', 'sara (#1)')
  expect(screen.getByLabelText('انتخاب کاربر')).toHaveAttribute('aria-invalid', 'false')
  expect(screen.getAllByRole('alert')).toHaveLength(2)
})

it('maps field errors and drops obsolete errors after switching scope', async () => {
  setup().mockRejectedValueOnce({ response: { status: 400, data: { errors: {
    user: ['Inactive user'], resource_id: ['این منبع بایگانی شده است.'], permission_type: ['Invalid choice'],
  } } } })
  await fill()
  click('اعطای مجوز')
  await screen.findByText('این منبع بایگانی شده است.')
  expect(screen.getByLabelText('انتخاب کاربر')).toHaveAccessibleDescription('کاربر انتخاب‌شده معتبر نیست.')
  expect(screen.getByLabelText('نوع مجوز')).toHaveAccessibleDescription('نوع مجوز انتخاب‌شده معتبر نیست.')
  choose('محدودهٔ دسترسی', 'مجموعه')
  await waitFor(() => expect(screen.getByLabelText('انتخاب مجموعه')).toBeEnabled())
  expect(screen.queryByText('این منبع بایگانی شده است.')).toBeNull()
  expect(screen.getByLabelText('انتخاب مجموعه')).toHaveAttribute('aria-invalid', 'false')
})

it('validates group and collection without requiring user or resource', async () => {
  const post = setup()
  await fill()
  choose('دریافت‌کننده', 'گروه')
  choose('محدودهٔ دسترسی', 'مجموعه')
  await waitFor(() => expect(screen.getByLabelText('انتخاب مجموعه')).toBeEnabled())
  click('اعطای مجوز')
  expect(screen.getByLabelText('انتخاب گروه')).toHaveAccessibleDescription('لطفاً گروه را انتخاب کنید.')
  expect(screen.getByLabelText('انتخاب مجموعه')).toHaveAccessibleDescription('لطفاً مجموعه را انتخاب کنید.')
  expect(post).not.toHaveBeenCalled()
})

it('does not offer write operations when permissions are unavailable', async () => {
  setup(Object.assign(new Error(), { response: { status: 404 } }))
  expect(await screen.findByText(/مدیریت مجوزها در حال توسعه/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'اعطای مجوز' })).toBeNull()
})
