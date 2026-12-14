import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import axiosClient from '../api/axiosClient'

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
    if (url === '/authors/') return { data: [{ id: 1, name: 'نویسنده اول' }] }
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

it.each(['ADMIN', 'LIBRARIAN'])('prefills the resource form and keeps save disabled for %s', async role => {
  openPage({ role })
  const title = await screen.findByRole('textbox', { name: 'عنوان' })
  expect(title).toHaveValue('منبع آزمایشی')
  expect(screen.getByLabelText('توضیحات')).toHaveValue('خلاصه فعلی')
  expect(screen.getByLabelText('سال انتشار')).toHaveValue('۱۴۰۴')
  expect(screen.getByLabelText('شابک')).toHaveValue('۹۷۸۱۲۳۴۵۶۷۸۹۰')
  expect(screen.getByLabelText('زبان')).toHaveValue('fa')
  expect(screen.getByLabelText('دسته‌بندی')).toHaveValue('3')
  expect(screen.getByLabelText('ناشر')).toHaveValue('2')
  expect(screen.getByRole('option', { name: 'نویسنده اول', selected: true })).toBeVisible()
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
