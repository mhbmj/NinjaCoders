import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import axiosClient from '../api/axiosClient'

async function choose(label, name) {
  const field = screen.getByLabelText(label)
  await waitFor(() => expect(field).toBeEnabled())
  fireEvent.click(field)
  fireEvent.click(screen.getByRole('option', { name }))
  fireEvent.blur(field)
}

const resource = {
  id: 8, title: 'منبع آزمایشی', description: 'خلاصه فعلی',
  authors: [{ id: 1, name: 'نویسنده اول' }], publisher: 2, category: 3,
  publication_year: 1404, isbn: '9781234567890', language: 'fa',
}

function openPage({ role, path = '/dashboard/resources/8/edit', response = resource } = {}) {
  if (role) localStorage.setItem('access_token', 'test-token')
  const get = vi.spyOn(axiosClient, 'get').mockImplementation(async url => {
    if (url === '/auth/me/') return { data: { role } }
    if (url === '/resources/8/') {
      if (response instanceof Error) throw response
      return { data: response }
    }
    if (url === '/authors/?is_translator=true') return { data: [{ id: 12, name: 'مترجم دوم' }] }
    if (url === '/authors/?is_author=true') return { data: [{ id: 1, name: 'نویسنده اول' }] }
    if (url === '/publishers/') return { data: [{ id: 2, name: 'ناشر فعلی' }] }
    if (url === '/categories/') return { data: [{ id: 3, name: 'تاریخ' }] }
    throw new Error(`Unexpected request: ${url}`)
  })
  window.history.replaceState({}, '', path)
  render(<App />)
  return get
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

const draft = { ...resource, version: 3, status: 'draft', file_type: 'pdf', calendar_type: 'jalali', access_policy: 'public' }
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const change = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } })

const translated = { ...draft, page_count: 350, original_language: 'fr', translators: [{ id: 9, name: 'سارا' }] }

it('shows translated book details with Persian labels and digits', async () => {
  openPage({ path: '/resources/8', response: translated })
  expect(await screen.findByText('سارا')).toBeVisible()
  expect(screen.getByText('فرانسوی')).toBeVisible()
  expect(screen.getByText('۳۵۰')).toBeVisible()
})

it('clears optional metadata without modifying authors', async () => {
  const patch = vi.spyOn(axiosClient, 'patch').mockResolvedValue({ data: { version: 4 } })
  openPage({ role: 'ADMIN', response: translated })
  expect(await screen.findByLabelText('تعداد صفحات')).toHaveValue('۳۵۰')
  change('تعداد صفحات', '')
  await choose('زبان اصلی اثر', 'ترجمه‌نشده یا نامشخص')
  click('حذف مترجم سارا')
  click('ذخیره پیش‌نویس')
  await screen.findByText('تغییرات ذخیره شد.')
  expect(patch).toHaveBeenCalledWith('/resources/8/', { version: 3, translators: [], original_language: null, page_count: null })
})

it('adds another translator and normalizes mixed digits on save', async () => {
  const patch = vi.spyOn(axiosClient, 'patch').mockResolvedValue({ data: { version: 4 } })
  openPage({ role: 'LIBRARIAN', response: translated })
  await screen.findByLabelText('تعداد صفحات')
  change('تعداد صفحات', '۴٢0')
  await choose('مترجمان', 'مترجم دوم')
  click('ذخیره پیش‌نویس')
  await screen.findByText('تغییرات ذخیره شد.')
  expect(patch).toHaveBeenCalledWith('/resources/8/', { version: 3, translators: [9, 12], page_count: 420 })
})

it.each(['۰', '-1', '۱.۵', 'abc', '2147483648'])('blocks invalid page counts %s', async value => {
  const post = vi.spyOn(axiosClient, 'post')
  openPage({ role: 'ADMIN', path: '/dashboard/resources/new' })
  await screen.findByLabelText('تعداد صفحات')
  change('تعداد صفحات', value)
  click('ذخیره پیش‌نویس')
  expect(screen.getByLabelText('تعداد صفحات')).toHaveAttribute('aria-invalid', 'true')
  expect(post).not.toHaveBeenCalled()
})

it('creates an incomplete draft from the panel without publishing', async () => {
  const post = vi.spyOn(axiosClient, 'post').mockResolvedValue({ data: { id: 8, status: 'draft' } })
  openPage({ role: 'ADMIN', path: '/dashboard/resources/new', response: draft })
  await screen.findByLabelText('عنوان')
  change('عنوان', 'کتاب ناتمام')
  click('ذخیره پیش‌نویس')
  await screen.findByRole('heading', { name: 'ویرایش منبع' })
  expect(post).toHaveBeenCalledWith('/resources/', { title: 'کتاب ناتمام', status: 'draft' })
})

it('patches only changes and publishes using the returned version', async () => {
  const patch = vi.spyOn(axiosClient, 'patch').mockResolvedValue({ data: { version: 4 } })
  const post = vi.spyOn(axiosClient, 'post').mockResolvedValue({ data: { status: 'published' } })
  openPage({ role: 'LIBRARIAN', response: draft })
  await screen.findByLabelText('عنوان')
  change('سال انتشار', '۲۰۲۵')
  await choose('نوع تقویم', 'میلادی')
  await choose('سیاست دسترسی', 'فقط اعضای کتابخانه')
  click('ذخیره پیش‌نویس')
  await screen.findByText('تغییرات ذخیره شد.')
  expect(patch).toHaveBeenCalledWith('/resources/8/', { publication_year: 2025, calendar_type: 'gregorian', access_policy: 'members', version: 3 })
  expect(post).not.toHaveBeenCalled()
  click('انتشار منبع')
  await screen.findByText('منبع منتشر شد.')
  expect(post).toHaveBeenCalledWith('/resources/8/publish/', { version: 4 })
})

it('shows missing publication fields without submitting', async () => {
  const post = vi.spyOn(axiosClient, 'post')
  openPage({ role: 'ADMIN', response: { ...draft, title: '', category: null, file_type: null } })
  await screen.findByLabelText('عنوان')
  click('انتشار منبع')
  expect(screen.getByLabelText('عنوان')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText('دسته‌بندی')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText('فایل اصلی')).toHaveAttribute('aria-invalid', 'true')
  expect(post).not.toHaveBeenCalled()
})

it('retains the input after conflict until the user reloads', async () => {
  vi.spyOn(axiosClient, 'patch').mockRejectedValue({ response: { status: 409 } })
  openPage({ role: 'ADMIN', response: draft })
  await screen.findByLabelText('عنوان')
  change('عنوان', 'موقت')
  click('ذخیره پیش‌نویس')
  const reload = await screen.findByRole('button', { name: 'دریافت نسخهٔ جدید' })
  expect(screen.getByLabelText('عنوان')).toHaveValue('موقت')
  fireEvent.click(reload)
  expect(await screen.findByLabelText('عنوان')).toHaveValue(resource.title)
})

it('shows publish errors on the relevant field', async () => {
  vi.spyOn(axiosClient, 'post').mockRejectedValue({ response: { status: 400, data: { errors: { access_policy: ['مجموعه انتخاب نشده است.'] } } } })
  openPage({ role: 'ADMIN', response: draft })
  await screen.findByLabelText('عنوان')
  click('انتشار منبع')
  await screen.findByText('مجموعه انتخاب نشده است.')
  expect(screen.getByLabelText('سیاست دسترسی')).toHaveAttribute('aria-invalid', 'true')
})

it('replaces only the selected file and prevents duplicate submissions', async () => {
  let finish
  const patch = vi.spyOn(axiosClient, 'patch').mockImplementation(() => new Promise(resolve => { finish = resolve }))
  openPage({ role: 'ADMIN', response: draft })
  const input = await screen.findByLabelText('فایل اصلی')
  const file = new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' })
  fireEvent.change(input, { target: { files: [file] } })
  click('ذخیره پیش‌نویس')
  expect(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' })).toBeDisabled()
  click('ذخیره پیش‌نویس')
  expect(patch).toHaveBeenCalledTimes(1)
  const body = patch.mock.calls[0][1]
  expect(body.get('file_path')).toEqual(file)
  expect(body.has('cover_image')).toBe(false)
  expect(body.get('version')).toBe('3')
  finish({ data: { version: 4 } })
  await screen.findByText('تغییرات ذخیره شد.')
})

it('shows duplicate file errors in Persian and preserves the selected file', async () => {
  vi.spyOn(axiosClient, 'patch').mockRejectedValue({ response: { status: 400, data: { errors: { file_path: ['This file has already been uploaded.'] } } } })
  openPage({ role: 'ADMIN', response: draft })
  const input = await screen.findByLabelText('فایل اصلی')
  const file = new File(['%PDF-1.4'], 'duplicate.pdf', { type: 'application/pdf' })
  fireEvent.change(input, { target: { files: [file] } })
  click('ذخیره پیش‌نویس')
  await screen.findByText('این فایل قبلاً ثبت شده است.')
  expect(input.files[0]).toBe(file)
  expect(input).toHaveAttribute('aria-invalid', 'true')
})

it.each(['ADMIN', 'LIBRARIAN'])('prefills the resource form and keeps save disabled for %s', async role => {
  openPage({ role })
  const title = await screen.findByRole('textbox', { name: 'عنوان' })
  expect(title).toHaveValue('منبع آزمایشی')
  expect(screen.getByLabelText('توضیحات')).toHaveValue('خلاصه فعلی')
  expect(screen.getByLabelText('سال انتشار')).toHaveValue('۱۴۰۴')
  expect(screen.getByLabelText('شابک')).toHaveValue('۹۷۸۱۲۳۴۵۶۷۸۹۰')
  expect(screen.getByLabelText('زبان')).toHaveValue('فارسی')
  await waitFor(() => {
    expect(screen.getByLabelText('دسته‌بندی')).toHaveValue('تاریخ')
    expect(screen.getByLabelText('ناشر')).toHaveValue('ناشر فعلی')
  })
  expect(screen.getByRole('button', { name: 'حذف نویسنده نویسنده اول' })).toBeVisible()
  const user = userEvent.setup()
  await user.clear(title)
  await user.type(title, 'عنوان جدید')
  expect(title).toHaveValue('عنوان جدید')
  expect(screen.getByRole('button', { name: 'ذخیره تغییرات' })).toBeDisabled()
})

it('opens editing from the staff detail page and returns to the resource', async () => {
  openPage({ role: 'LIBRARIAN', path: '/resources/8' })
  const user = userEvent.setup()
  const main = within(screen.getByRole('main'))
  await user.click(await main.findByRole('link', { name: 'ویرایش منبع' }))
  expect(await main.findByRole('textbox', { name: 'عنوان' })).toHaveValue('منبع آزمایشی')
  await user.click(main.getByRole('link', { name: 'انصراف' }))
  expect(await main.findByRole('heading', { name: 'منبع آزمایشی' })).toBeVisible()
})

it.each([
  [null, 'ورود به حساب کاربری'],
  ['MEMBER', 'دسترسی به این بخش مجاز نیست'],
  ['RESEARCHER', 'دسترسی به این بخش مجاز نیست'],
])('protects the edit URL for %s without fetching the resource', async (role, heading) => {
  const get = openPage({ role })
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
  expect(get).not.toHaveBeenCalledWith('/resources/8/', expect.anything())
})

it('shows a missing-resource message instead of an empty edit form', async () => {
  const response = Object.assign(new Error('Missing resource'), { response: { status: 404 } })
  openPage({ role: 'ADMIN', response })
  expect(await screen.findByRole('alert')).toHaveTextContent('منبع پیدا نشد.')
  expect(screen.queryByRole('textbox', { name: 'عنوان' })).toBeNull()
})
