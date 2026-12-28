import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import client from '../api/axiosClient'

const account = { id: 8, username: 'sara', email: 's@example.com', role: 'MEMBER', account_status: 'active' }
function open(role = 'ADMIN', list = () => ({ results: [account], count: 1 })) {
  if (role) localStorage.setItem('access_token', 'test')
  const get = vi.spyOn(client, 'get').mockImplementation(async (url, config) => {
    if (url === '/auth/me/') return { data: { id: 1, role, username: 'admin', account_status: 'active' } }
    if (url !== '/admin/users/') throw new Error(url)
    return { data: list(config.params) }
  })
  window.history.replaceState({}, '', '/dashboard/users')
  render(<App />)
  return get
}
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})
const button = name => screen.getByRole('button', { name })
function change(name, value) {
  const field = screen.getByLabelText(name)
  if (field.getAttribute('role') === 'combobox') {
    fireEvent.click(field)
    fireEvent.click(screen.getByRole('option', { name: value, exact: true }))
  } else fireEvent.change(field, { target: { value } })
}

it.each(['LIBRARIAN', 'MEMBER', 'RESEARCHER', null])('denies access before fetching users for %s', async role => {
  const get = open(role)
  await screen.findByRole('heading', { name: role ? 'دسترسی به این بخش مجاز نیست' : 'ورود به حساب کاربری' })
  expect(get.mock.calls.some(([url]) => url === '/admin/users/')).toBe(false)
})

it('confirms changes and reflects the saved role and status', async () => {
  const patch = vi.spyOn(client, 'patch').mockResolvedValue({ data: { ...account, role: 'RESEARCHER', account_status: 'inactive' } })
  open()
  fireEvent.click(await screen.findByRole('button', { name: 'ویرایش sara' }))
  expect(button('ذخیره تغییرات')).toBeDisabled()
  expect(within(screen.getByLabelText('نقش')).queryByRole('option', { name: 'مهمان' })).toBeNull()
  change('نقش', 'پژوهشگر')
  change('وضعیت حساب', 'غیرفعال')
  fireEvent.click(button('ذخیره تغییرات'))
  expect(patch).not.toHaveBeenCalled()
  fireEvent.click(button('تأیید تغییرات'))
  await screen.findByText('تغییرات ذخیره شد.')
  expect(patch).toHaveBeenCalledWith('/admin/users/8/', { role: 'RESEARCHER', account_status: 'inactive' })
  expect(within(button('ویرایش sara').closest('li')).getByText('پژوهشگر')).toBeVisible()
  expect(within(button('ویرایش sara').closest('li')).getByText('غیرفعال')).toBeVisible()
})

it('keeps unsaved input and shows server field errors', async () => {
  const patch = vi.spyOn(client, 'patch').mockRejectedValue({ response: { status: 400, data: { errors: { account_status: ['امکان مسدودسازی وجود ندارد.'] } } } })
  open()
  fireEvent.click(await screen.findByRole('button', { name: 'ویرایش sara' }))
  change('وضعیت حساب', 'مسدود')
  fireEvent.click(button('ذخیره تغییرات'))
  fireEvent.click(button('تأیید تغییرات'))
  await screen.findByText('امکان مسدودسازی وجود ندارد.')
  expect(screen.getByLabelText('وضعیت حساب')).toHaveValue('مسدود')
  expect(patch).toHaveBeenCalledWith('/admin/users/8/', { account_status: 'blocked' })
  fireEvent.click(button('انصراف'))
  expect(within(button('ویرایش sara').closest('li')).getByText('فعال')).toBeVisible()
})

it('combines server filters, preserves them across pages and refreshes after a role change', async () => {
  let updated = false
  const get = open('ADMIN', ({ page }) => ({ results: updated ? [] : [account], next: page === 1 }))
  vi.spyOn(client, 'patch').mockImplementation(async () => {
    updated = true
    return { data: { ...account, role: 'LIBRARIAN' } }
  })
  await screen.findByText('sara')
  change('فیلتر نقش', 'عضو عادی')
  change('فیلتر وضعیت حساب', 'فعال')
  change('جست‌وجوی کاربران', 'sara')
  fireEvent.click(button('جست‌وجو'))
  fireEvent.click(await screen.findByRole('button', { name: 'بعدی' }))
  expect(get.mock.calls.at(-1)[1].params).toEqual({ page: 2, search: 'sara', role: 'MEMBER', account_status: 'active' })
  fireEvent.click(await screen.findByRole('button', { name: 'ویرایش sara' }))
  change('نقش', 'کتابدار')
  fireEvent.click(button('ذخیره تغییرات'))
  fireEvent.click(button('تأیید تغییرات'))
  expect(await screen.findByText('کاربری پیدا نشد.')).toBeVisible()
  expect(get.mock.calls.at(-1)[1].params.page).toBe(1)
})

it('paginates and resets the page when searching', async () => {
  const get = open('ADMIN', ({ page, search }) => ({ results: search ? [] : [account], next: page === 1 && !search }))
  fireEvent.click(await screen.findByRole('button', { name: 'بعدی' }))
  await waitFor(() => expect(get.mock.calls.at(-1)[1].params.page).toBe(2))
  change('جست‌وجوی کاربران', '  test  ')
  fireEvent.click(button('جست‌وجو'))
  await screen.findByText('کاربری پیدا نشد.')
  expect(get.mock.calls.at(-1)[1].params).toEqual({ search: 'test', page: 1 })
})

it('retries an unavailable API without displaying fabricated accounts', async () => {
  let failed = true
  open('ADMIN', () => {
    if (failed) throw { response: { status: 404 } }
    return [account]
  })
  await screen.findByText('سرویس مدیریت کاربران هنوز در دسترس نیست.')
  failed = false
  fireEvent.click(button('تلاش دوباره'))
  await screen.findByRole('button', { name: 'ویرایش sara' })
})

it('pins the signed-in account once across pages and prevents self edits', async () => {
  open('ADMIN', ({ page }) => ({ results: page === 1 ? [account, { ...account, id: '1', username: 'admin', role: 'ADMIN' }] : [account], next: page === 1 }))
  await screen.findByText('حساب شما')
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('admin')
  expect(screen.queryByRole('button', { name: 'ویرایش admin' })).toBeNull()
  fireEvent.click(button('بعدی'))
  await screen.findByText('حساب شما')
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('admin')
  change('فیلتر نقش', 'عضو عادی')
  await screen.findByText('حساب شما')
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('admin')
  fireEvent.click(button('پاک کردن فیلترها'))
  expect(screen.getByLabelText('فیلتر نقش')).toHaveValue('همهٔ نقش‌ها')
})
