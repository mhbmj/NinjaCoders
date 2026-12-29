import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import client from '../api/axiosClient'
import PlanCoverage from '../components/PlanCoverage'

afterEach(() => vi.restoreAllMocks())
const endpoint = '/admin/subscription-plans/3/collections/'
const click = name => fireEvent.click(screen.getByRole('button', { name }))

async function setup() {
  const get = vi.spyOn(client, 'get').mockImplementation(async path => {
    if (path === '/subscription-plans/') return { data: { results: [{ id: 3, title: 'ماهانه', is_active: true }] } }
    if (path === '/collections/') return { data: [{ id: 7, title: 'علمی' }, { id: 8, title: 'هنر' }] }
    if (path === endpoint) return { data: { plan_id: 3, collection_ids: [7] } }
    throw new Error(path)
  })
  const put = vi.spyOn(client, 'put').mockImplementation(async (path, data) => ({ data }))
  render(<PlanCoverage />)
  expect(get).not.toHaveBeenCalled()
  click('پوشش مجموعه‌های طرح')
  fireEvent.click(await screen.findByLabelText('طرح موردنظر'))
  fireEvent.click(screen.getByRole('option', { name: 'ماهانه' }))
  await screen.findByRole('button', { name: /حذف از پوشش علمی/ })
  return put
}

it('preserves edits when collapsed and only updates after confirmation', async () => {
  const put = await setup()
  fireEvent.click(screen.getByLabelText('مجموعه‌های تحت پوشش'))
  fireEvent.click(screen.getByRole('option', { name: /هنر/ }))
  fireEvent.blur(screen.getByLabelText('مجموعه‌های تحت پوشش'))
  click('پوشش مجموعه‌های طرح')
  click('پوشش مجموعه‌های طرح')
  click('بررسی تغییرات')
  expect(put).not.toHaveBeenCalled()
  click('تأیید و ذخیره')
  await screen.findByText(/ذخیره شد/)
  expect(put).toHaveBeenCalledWith(endpoint, { collection_ids: [7, 8], previous_collection_ids: [7] }, expect.anything())
  expect(screen.getByRole('button', { name: 'بررسی تغییرات' })).toBeDisabled()
})

it('warns about clearing all coverage and requires a reload on conflicting edits', async () => {
  const put = await setup()
  put.mockRejectedValueOnce({ response: { status: 409 } })
  click(/حذف از پوشش علمی/)
  click('بررسی تغییرات')
  expect(screen.getByRole('status')).toHaveTextContent('پوشش همهٔ مجموعه‌ها')
  click('تأیید و ذخیره')
  expect(await screen.findByRole('alert')).toHaveTextContent('تغییر کرده‌اند')
  expect(put).toHaveBeenCalledWith(endpoint, { collection_ids: [], previous_collection_ids: [7] }, expect.anything())
  click('تلاش دوباره')
  await waitFor(() => expect(screen.getByLabelText('طرح موردنظر')).toHaveValue(''))
})
