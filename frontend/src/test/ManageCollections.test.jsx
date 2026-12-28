import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ManageCollections from '../pages/ManageCollections'
import client from '../api/axiosClient'

vi.mock('../api/axiosClient', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))
afterEach(() => vi.resetAllMocks())

const collection = { id: 1, title: 'ادبیات', is_confidential: true, description: 'رمان', resource_ids: [4, 99] }
const tag = { id: 2, title: 'شعر', slug: 'poetry', resources: [{ id: 4 }] }
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const change = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } })

function setup(detail = collection) {
  client.get.mockImplementation(async (path, config) => {
    if (path === '/collections/') return { data: { results: [collection] } }
    if (path === '/collections/1/') return { data: detail }
    if (path === '/tags/') return { data: [tag] }
    if (path === '/tags/2/') return { data: tag }
    if (path === '/resources/') return { data: config.params.page === 1 ?
      { results: [{ id: 4, title: 'کتاب اول' }], next: '?page=2' } :
      { results: [{ id: 5, title: 'کتاب دوم' }] } }
    throw new Error(path)
  })
  render(<ManageCollections />)
}

it('shows accessible loading dots until the collection list arrives', async () => {
  setup()
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent('در حال دریافت')
  expect(status.querySelectorAll('.loading-dots > span')).toHaveLength(3)
  await screen.findByText('ادبیات')
  expect(status).not.toBeInTheDocument()
})

it('creates a confidential collection with resources across pages and searches', async () => {
  setup()
  await screen.findByText('ادبیات')
  click('مجموعه جدید')
  change('عنوان مجموعه', '  منتخب  ')
  change('توضیحات', 'شرح')
  fireEvent.click(screen.getByLabelText('مجموعهٔ محرمانه'))
  fireEvent.click(await screen.findByLabelText(/کتاب اول/))
  change('جست‌وجو در منابع', 'دوم')
  expect(screen.queryByText('کتاب اول')).toBeNull()
  fireEvent.click(screen.getByLabelText(/کتاب دوم/))
  click('ایجاد مجموعه')
  expect(await screen.findByText('مجموعه ایجاد شد.')).toBeVisible()
  expect(client.post).toHaveBeenCalledWith('/collections/', {
    title: 'منتخب', is_confidential: true, description: 'شرح', resource_ids: [4, 5],
  })
})

it('preserves unlisted IDs when changing membership', async () => {
  setup()
  await screen.findByText('ادبیات')
  click('ویرایش ادبیات')
  const first = await screen.findByLabelText(/کتاب اول/)
  expect(first).toBeChecked()
  expect(screen.getByLabelText('مجموعهٔ محرمانه')).toBeChecked()
  fireEvent.click(first)
  click('ذخیره تغییرات')
  await screen.findByText('مجموعه ویرایش شد.')
  expect(client.patch).toHaveBeenCalledWith('/collections/1/', {
    title: 'ادبیات', description: 'رمان', is_confidential: true, resource_ids: [99],
  })
})

it('never clears missing memberships on a metadata edit', async () => {
  setup({ ...collection, resource_ids: undefined })
  await screen.findByText('ادبیات')
  click('ویرایش ادبیات')
  await screen.findByText(/اطلاعات عضویت/)
  change('عنوان مجموعه', 'داستان')
  click('ذخیره تغییرات')
  await screen.findByText('مجموعه ویرایش شد.')
  expect(client.patch.mock.calls[0][1]).not.toHaveProperty('resource_ids')
})

it('filters tags live and validates title and slug before creating', async () => {
  setup()
  click('برچسب‌ها')
  await screen.findByText('شعر')
  change('جست‌وجو در برچسب‌ها', 'دیگر')
  expect(screen.getByText('نتیجه‌ای پیدا نشد.')).toBeVisible()
  click('برچسب جدید')
  change('عنوان برچسب', '  ')
  change('نامک', 'invalid slug')
  click('ایجاد برچسب')
  expect(screen.getAllByRole('alert')).toHaveLength(2)
  expect(client.post).not.toHaveBeenCalled()
  change('عنوان برچسب', 'داستان')
  change('نامک', 'short-story')
  fireEvent.click(await screen.findByLabelText(/کتاب دوم/))
  click('ایجاد برچسب')
  await screen.findByText('برچسب ایجاد شد.')
  expect(client.post).toHaveBeenCalledWith('/tags/', { title: 'داستان', slug: 'short-story', resource_ids: [5] })
})

it('removes the last resource from a tag', async () => {
  setup()
  click('برچسب‌ها')
  await screen.findByText('شعر')
  click('ویرایش شعر')
  fireEvent.click(await screen.findByLabelText(/کتاب اول/))
  click('ذخیره تغییرات')
  await screen.findByText('برچسب ویرایش شد.')
  expect(client.patch).toHaveBeenCalledWith('/tags/2/', { title: 'شعر', slug: 'poetry', resource_ids: [] })
})

it('requires confirmation before deletion and refreshes the list', async () => {
  setup()
  await screen.findByText('ادبیات')
  for (const name of ['ویرایش ادبیات', 'حذف ادبیات']) {
    const action = screen.getByRole('button', { name })
    expect(action).toHaveAttribute('title', name)
    expect(action.textContent).toBe('')
    expect(action.querySelector('svg')).toBeInTheDocument()
  }
  click('حذف ادبیات')
  click('انصراف')
  expect(client.delete).not.toHaveBeenCalled()
  click('حذف ادبیات')
  client.get.mockResolvedValueOnce({ data: [] })
  click('تأیید حذف')
  await screen.findByText('هنوز مجموعه‌ای ثبت نشده است.')
  expect(client.delete).toHaveBeenCalledWith('/collections/1/')
})

it('keeps unsaved input after conflict and prevents double submission', async () => {
  setup()
  await screen.findByText('ادبیات')
  click('مجموعه جدید')
  change('عنوان مجموعه', 'جدید')
  client.post.mockRejectedValueOnce({ response: { status: 409 } })
  click('ایجاد مجموعه')
  click('در حال ذخیره…')
  expect(await screen.findByRole('alert')).toHaveTextContent('تداخل')
  expect(client.post).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText('عنوان مجموعه')).toHaveValue('جدید')
})

it('handles denied access and allows retry', async () => {
  client.get.mockRejectedValueOnce({ response: { status: 403 } })
  setup()
  expect(await screen.findByRole('alert')).toHaveTextContent('اجازه')
  expect(screen.getByRole('button', { name: 'مجموعه جدید' })).toBeDisabled()
  click('تلاش مجدد')
  await waitFor(() => expect(screen.getByText('ادبیات')).toBeVisible())
})

it('explains unavailable collection and tag endpoints separately', async () => {
  client.get.mockRejectedValue({ response: { status: 404 } })
  render(<ManageCollections />)
  await screen.findByText(/مدیریت مجموعه‌ها در حال توسعه/)
  click('برچسب‌ها')
  await screen.findByText(/مدیریت برچسب‌ها در حال توسعه/)
  expect(screen.queryByRole('alert')).toBeNull()
})
