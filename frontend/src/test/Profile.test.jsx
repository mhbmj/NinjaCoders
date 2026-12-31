import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import App from '../App'
import client from '../api/axiosClient'

const user = {
  id: 5, role: 'MEMBER', username: 'sara', first_name: 'سارا', last_name: 'کریمی',
  email: 'sara@example.com', account_status: 'active', date_joined: '2026-01-03T08:00:00Z', phone_number: null,
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

async function openProfile(role = user.role, avatar = null) {
  localStorage.setItem('access_token', 'test')
  vi.spyOn(client, 'get').mockResolvedValue({ data: { ...user, role, avatar } })
  window.history.replaceState({}, '', '/my-library/profile')
  render(<App />)
  await screen.findByLabelText('نام')
}

it('sends only edited fields and refreshes the header and cached profile', async () => {
  const updated = { ...user, first_name: 'مهتاب', phone_number: '09121234567' }
  const patch = vi.spyOn(client, 'patch').mockResolvedValue({ data: updated })
  vi.spyOn(toast, 'success').mockReturnValue('ok')
  await openProfile()
  const save = screen.getByRole('button', { name: 'ذخیره تغییرات' })
  expect(save).toBeDisabled()
  expect(screen.getByText(user.email)).toBeVisible()
  expect(screen.queryByLabelText('ایمیل')).toBeNull()
  fireEvent.change(screen.getByLabelText('نام'), { target: { value: ' مهتاب ' } })
  fireEvent.change(screen.getByLabelText('شماره موبایل'), { target: { value: '۰۹۱۲۱۲۳۴۵۶۷' } })
  fireEvent.click(save)
  expect(await screen.findByRole('button', { name: /مهتاب کریمی/ })).toBeVisible()
  expect(patch).toHaveBeenCalledWith('/auth/me/', { first_name: 'مهتاب', phone_number: '09121234567' }, { inlineFeedback: true })
  expect(JSON.parse(localStorage.getItem('user_info'))).toEqual(updated)
  expect(save).toBeDisabled()
})

it('focuses an invalid phone and restores saved values on cancel', async () => {
  const patch = vi.spyOn(client, 'patch')
  await openProfile('RESEARCHER')
  const phone = screen.getByLabelText('شماره موبایل')
  fireEvent.change(phone, { target: { value: '۱۲۳' } })
  fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
  expect(phone).toHaveFocus()
  expect(phone).toHaveAccessibleDescription(/۱۱ رقم/)
  fireEvent.click(screen.getByRole('button', { name: 'انصراف' }))
  expect(phone).toHaveValue('')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(patch).not.toHaveBeenCalled()
})

it('preserves edits on a server validation error without updating the account', async () => {
  vi.spyOn(client, 'patch').mockRejectedValue({ response: { data: { last_name: ['invalid'] } } })
  await openProfile('LIBRARIAN')
  const last = screen.getByLabelText('نام خانوادگی')
  fireEvent.change(last, { target: { value: 'جدید' } })
  fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }))
  await waitFor(() => expect(last).toHaveFocus())
  expect(last).toHaveValue('جدید')
  expect(screen.getByRole('button', { name: /سارا کریمی/ })).toBeVisible()
})

it('redirects guests to login', async () => {
  window.history.replaceState({}, '', '/my-library/profile')
  render(<App />)
  await waitFor(() => expect(window.location.pathname).toBe('/login'))
  expect(screen.queryByLabelText('شماره موبایل')).toBeNull()
})

const button = name => screen.getByRole('button', { name })

async function passwordForm(openPage = true) {
  localStorage.setItem('refresh_token', 'previous')
  if (openPage) await openProfile()
  fireEvent.click(button('تغییر رمز عبور'))
  const form = within(screen.getByRole('dialog'))
  const current = form.getByLabelText('رمز عبور فعلی')
  const next = form.getByLabelText('رمز عبور جدید')
  const repeat = form.getByLabelText('تکرار رمز عبور جدید')
  fireEvent.change(current, { target: { value: 'Previous-123' } })
  for (const field of [next, repeat]) fireEvent.change(field, { target: { value: 'NewSecret-987' } })
  return { current, next, repeat, save: button('ذخیره رمز جدید') }
}

it('estimates only the new password locally and clears the meter when the input is empty', async () => {
  const post = vi.spyOn(client, 'post')
  const { current, next, repeat } = await passwordForm()
  const change = value => fireEvent.change(next, { target: { value } })
  const meter = () => screen.getByRole('meter', { name: 'قدرت رمز عبور جدید' })
  change('')
  expect(screen.queryByRole('meter')).toBeNull()
  expect(next).toHaveAccessibleDescription(/۸ تا ۱۲۸/)
  for (const [value, score, label] of [
    ['Ab1!', 1, 'خیلی ضعیف'],
    ['کتاب۷خانه', 2, 'متوسط'],
    ['NewSecret-987', 3, 'قوی'],
    ['کوهستان آبی و دریای آرام ۱۴۰۵', 4, 'بسیار قوی'],
  ]) {
    change(value)
    expect(meter()).toHaveAttribute('aria-valuenow', String(score))
    expect(meter()).toHaveAttribute('aria-valuetext', label)
    expect(next).toHaveAccessibleDescription(new RegExp(label))
  }
  fireEvent.change(current, { target: { value: 'a' } })
  fireEvent.change(repeat, { target: { value: 'b' } })
  fireEvent.click(button('نمایش رمز عبور جدید'))
  expect(meter()).toHaveAttribute('aria-valuenow', '4')
  expect(post).not.toHaveBeenCalled()
  expect(JSON.stringify(localStorage)).not.toContain('کوهستان')
  change('')
  expect(screen.queryByRole('meter')).toBeNull()
})

it('does not rate invalid or repetitive passwords highly and preserves submit errors', async () => {
  const { next, save } = await passwordForm()
  for (const value of ['بدون هیچ عددی در متن', '1234567890123456', 'Ab1!Ab1!Ab1!Ab1!', 'a'.repeat(128) + '1', ' NewSecret-987']) {
    fireEvent.change(next, { target: { value } })
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '1')
  }
  fireEvent.click(save)
  expect(next).toHaveAccessibleDescription(/فاصله/)
  expect(screen.queryByRole('meter')).toBeNull()
  fireEvent.change(next, { target: { value: 'NewSecret-987' } })
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '3')
})

it('replaces both tokens without losing unsaved profile changes or storing passwords', async () => {
  const post = vi.spyOn(client, 'post').mockResolvedValue({ data: { access: 'fresh', refresh: 'renewed' } })
  vi.spyOn(toast, 'success').mockReturnValue('ok')
  // The dialog must not submit or reset the separate profile form.
  await openProfile()
  fireEvent.change(screen.getByLabelText('نام'), { target: { value: 'پیش‌نویس' } })
  const { current, next, save } = await passwordForm(false)
  expect(current).toHaveFocus()
  fireEvent.click(button('نمایش رمز عبور جدید'))
  expect(next).toHaveAttribute('type', 'text')
  expect(current).toHaveAttribute('type', 'password')
  fireEvent.click(save)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(post).toHaveBeenCalledWith('/auth/me/password/', {
    current_password: 'Previous-123', new_password: 'NewSecret-987', confirm_password: 'NewSecret-987',
  }, { inlineFeedback: true })
  expect(localStorage.getItem('access_token')).toBe('fresh')
  expect(localStorage.getItem('refresh_token')).toBe('renewed')
  expect(JSON.stringify(localStorage)).not.toContain('NewSecret')
  expect(screen.getByLabelText('نام')).toHaveValue('پیش‌نویس')
  expect(window.location.pathname).toBe('/my-library/profile')
})

it('checks confirmation locally and clears secrets on cancel', async () => {
  const post = vi.spyOn(client, 'post')
  const { repeat, save } = await passwordForm()
  fireEvent.change(repeat, { target: { value: 'Different' } })
  fireEvent.click(save)
  expect(repeat).toHaveFocus()
  expect(repeat).toHaveAccessibleDescription(/یکسان نیست/)
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'انصراف' }))
  fireEvent.click(button('تغییر رمز عبور'))
  expect(screen.getByLabelText('رمز عبور فعلی')).toHaveValue('')
  expect(screen.queryByRole('meter')).toBeNull()
})

it('keeps tokens on incorrect password and reports rate limiting without duplicate submissions', async () => {
  const post = vi.spyOn(client, 'post')
    .mockRejectedValueOnce({ response: { status: 400, data: { current_password: ['رمز عبور فعلی درست نیست.'] } } })
    .mockRejectedValueOnce({ response: { status: 429 } })
  const { current, save } = await passwordForm()
  fireEvent.click(save)
  expect(save).toBeDisabled()
  await waitFor(() => expect(current).toHaveAccessibleDescription(/درست نیست/))
  expect(current).toHaveFocus()
  fireEvent.click(save)
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('تعداد تلاش‌ها'))
  expect(post).toHaveBeenCalledTimes(2)
  expect(localStorage.getItem('refresh_token')).toBe('previous')
  expect(localStorage.getItem('access_token')).toBe('test')
})

it('does not overwrite a new session if the user signed out during a change', async () => {
  vi.spyOn(client, 'post').mockImplementation(async () => {
    localStorage.setItem('refresh_token', 'new-login')
    return { data: { access: 'stale', refresh: 'stale' } }
  })
  const { save } = await passwordForm()
  fireEvent.click(save)
  expect(await screen.findByRole('alert')).toHaveTextContent('نشست شما تغییر کرده است')
  expect(localStorage.getItem('refresh_token')).toBe('new-login')
})

const selectPhoto = file => fireEvent.change(screen.getByLabelText('فایل عکس پروفایل'), { target: { files: [file] } })

it('previews and replaces a photo without submitting drafts or caching the image', async () => {
  const revoke = vi.fn()
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:preview'
    static revokeObjectURL = revoke
  })
  vi.spyOn(toast, 'success').mockReturnValue('ok')
  const photo = 'data:image/jpeg;base64,bmV3'
  const patch = vi.spyOn(client, 'patch').mockResolvedValue({ data: { ...user, avatar: photo } })
  await openProfile('ADMIN', 'data:image/jpeg;base64,b2xk')
  fireEvent.change(screen.getByLabelText('نام'), { target: { value: 'پیش‌نویس' } })
  fireEvent.click(button('مدیریت عکس پروفایل'))
  const file = new File(['image'], 'photo.jpg', { type: 'image/jpeg' })
  selectPhoto(file)
  expect(screen.getByAltText('پیش‌نمایش عکس پروفایل')).toHaveAttribute('src', 'blob:preview')
  expect(patch).not.toHaveBeenCalled()
  fireEvent.click(button('ذخیره عکس'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  const [path, body] = patch.mock.calls[0]
  expect(path).toBe('/auth/me/')
  expect([...body.keys()]).toEqual(['avatar'])
  expect(body.get('avatar').name).toBe('photo.jpg')
  expect(button('مدیریت عکس پروفایل').querySelector('img')).toHaveAttribute('src', photo)
  expect(button(/سارا کریمی/).querySelector('img')).toHaveAttribute('src', photo)
  expect(screen.getByLabelText('نام')).toHaveValue('پیش‌نویس')
  expect(revoke).toHaveBeenCalledWith('blob:preview')
  expect(localStorage.getItem('user_info')).not.toContain('base64')
})

it('requires confirmation to delete, keeps the photo after a failure and allows retry', async () => {
  vi.spyOn(toast, 'success').mockReturnValue('ok')
  const patch = vi.spyOn(client, 'patch').mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ data: { ...user, avatar: null } })
  await openProfile('MEMBER', 'data:image/jpeg;base64,b2xk')
  fireEvent.click(button('مدیریت عکس پروفایل'))
  fireEvent.click(button('حذف عکس'))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'انصراف' }))
  expect(patch).not.toHaveBeenCalled()
  fireEvent.click(button('مدیریت عکس پروفایل'))
  fireEvent.click(button('حذف عکس'))
  fireEvent.click(button('تأیید حذف'))
  expect(await screen.findByRole('alert')).toHaveTextContent('تغییر عکس انجام نشد')
  expect(screen.getByAltText('پیش‌نمایش عکس پروفایل')).toBeVisible()
  fireEvent.click(button('تأیید حذف'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(patch).toHaveBeenCalledWith('/auth/me/', { avatar: null }, { inlineFeedback: true })
  expect(button('مدیریت عکس پروفایل')).toHaveTextContent('س')
  expect(button(/سارا کریمی/).querySelector('img')).toBeNull()
})

it('rejects invalid photo types and sizes before sending anything', async () => {
  const patch = vi.spyOn(client, 'patch')
  await openProfile()
  fireEvent.click(button('مدیریت عکس پروفایل'))
  selectPhoto(new File(['file'], 'fake.svg', { type: 'image/svg+xml' }))
  expect(screen.getByRole('alert')).toHaveTextContent('JPG')
  selectPhoto(new File([new Uint8Array(5242881)], 'big.png', { type: 'image/png' }))
  expect(screen.getByRole('alert')).toHaveTextContent('۵ مگابایت')
  expect(patch).not.toHaveBeenCalled()
})
