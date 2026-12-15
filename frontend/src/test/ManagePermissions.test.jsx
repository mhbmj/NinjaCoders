import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import client from '../api/axiosClient'
import ManagePermissions from '../pages/ManagePermissions'

afterEach(() => vi.restoreAllMocks())

const endpoint = '/admin/permissions/'
const permission = {
  id: 5, user_id: 1, resource_id: 2, is_active: true,
  start_date: '2025-01-01T10:00:00Z', permission_type: 'download',
}

function setup(list = []) {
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
async function fill() {
  await screen.findByText(/sara/)
  change('انتخاب کاربر', '1')
  change('انتخاب منبع', '2')
  change('نوع مجوز', 'download')
}

it('grants an individual resource permission with no expiry', async () => {
  const post = setup()
  await fill()
  expect(screen.getByText('هنوز مجوزی ثبت نشده است.')).toBeVisible()
  click('اعطای مجوز')
  expect(await screen.findByText('مجوز ثبت شد.')).toBeVisible()
  expect(post).toHaveBeenCalledWith(endpoint, {
    user_id: 1, resource_id: 2, permission_type: 'download', start_date: expect.any(String), end_date: null,
  })
})

it('discards previous IDs when switching to a group and collection', async () => {
  const post = setup()
  await fill()
  change('دریافت‌کننده', 'group')
  change('محدودهٔ دسترسی', 'collection')
  await screen.findByText(/استادان/)
  change('انتخاب گروه', '3')
  change('انتخاب مجموعه', '4')
  change('نوع مجوز', 'online_read')
  change('شروع اعتبار', '2030-01-01T12:00')
  change('پایان اعتبار', '2030-02-01T12:00')
  click('اعطای مجوز')
  await screen.findByText('مجوز ثبت شد.')
  expect(post).toHaveBeenCalledWith(endpoint, {
    group_id: 3, collection_id: 4, permission_type: 'online_read',
    start_date: new Date('2030-01-01T12:00').toISOString(), end_date: new Date('2030-02-01T12:00').toISOString(),
  })
})

it('rejects equal start and end times', async () => {
  const post = setup()
  await fill()
  change('شروع اعتبار', '2030-01-01T12:00')
  change('پایان اعتبار', '2030-01-01T12:00')
  click('اعطای مجوز')
  expect(screen.getByRole('alert')).toHaveTextContent('بعد از شروع')
  expect(post).not.toHaveBeenCalled()
})

it('keeps form values on duplicate conflicts', async () => {
  setup().mockRejectedValueOnce({ response: { status: 409 } })
  await fill()
  click('اعطای مجوز')
  expect(await screen.findByRole('alert')).toHaveTextContent('قبلاً ثبت')
  expect(screen.getByLabelText('انتخاب کاربر')).toHaveValue('1')
})

it('revokes only after confirmation and refreshes the list', async () => {
  const list = [permission]
  const post = setup(list)
  await screen.findByText('لغو مجوز')
  click('لغو مجوز')
  click('انصراف')
  expect(post).not.toHaveBeenCalled()
  click('لغو مجوز')
  list.length = 0
  click('تأیید لغو')
  await screen.findByText('هنوز مجوزی ثبت نشده است.')
  expect(post).toHaveBeenCalledWith(endpoint + '5/revoke/')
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
