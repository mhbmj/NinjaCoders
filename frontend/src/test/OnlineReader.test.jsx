import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../context/ThemeContext'
import OnlineReader from '../pages/OnlineReader'
import axiosClient from '../api/axiosClient'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 2 } }) }))
vi.mock('../api/axiosClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../reader/epub', () => ({
  openEpub: async () => ({ type: 'epub', labels: ['اول', 'دوم'], count: 2, load: async i => ['صبح', 'شب'][i] }),
}))

function open() {
  return render(<MemoryRouter initialEntries={['/resources/8/read']}><ThemeProvider><Routes>
    <Route path="/resources/:id/read" element={<OnlineReader />} />
  </Routes></ThemeProvider></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  axiosClient.post.mockResolvedValue({ status: 200, data: {
    resource_id: 8, version: 1, file_type: 'epub', file_size: 100, max_range_bytes: 8,
    content_url: '/api/resources/8/read/content/', read_ticket: 'ticket', expires_in: 300,
  } })
  axiosClient.get.mockResolvedValue({ status: 206, data: new ArrayBuffer(1),
    headers: { 'content-type': 'application/epub+zip', 'content-range': 'bytes 0-0/100' } })
})

it('opens directly, changes font size, navigates with the keyboard and stops on unmount', async () => {
  const view = open()
  expect(await screen.findByText('صبح')).toBeVisible()
  expect(screen.getByRole('link')).toHaveAttribute('href', '/resources/8')
  fireEvent.click(screen.getByLabelText('افزایش اندازه متن'))
  expect(screen.getByText('۱۱۰٪')).toBeVisible()
  fireEvent.keyDown(window, { key: 'ArrowLeft' })
  expect(await screen.findByText('شب')).toBeVisible()
  expect(screen.getByLabelText('بخش بعدی')).toBeDisabled()
  expect(axiosClient.get).toHaveBeenCalledOnce()
  view.unmount()
  expect(axiosClient.post.mock.calls[0][2].signal.aborted).toBe(true)
})

it('clears the chapter if authorization changes on navigation', async () => {
  open()
  await screen.findByText('صبح')
  axiosClient.get.mockRejectedValueOnce({ response: { status: 403 } })
  fireEvent.click(screen.getByLabelText('فهرست فصل‌ها'))
  fireEvent.click(screen.getByRole('option', { name: /دوم/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('مجوز مطالعه')
  expect(screen.queryByText('صبح')).toBeNull()
  expect(screen.queryByText('شب')).toBeNull()
  expect(axiosClient.post.mock.calls[0][2].signal.aborted).toBe(true)
})

it.each([[403, 'مجوز'], [404, 'در دسترس نیست'], [410, 'پایان'], [422, 'ناخوانا'], [503, 'سرویس']])(
  'shows a safe error for %s and allows a fresh session', async (status, message) => {
    axiosClient.post.mockRejectedValueOnce({ response: { status } })
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    fireEvent.click(screen.getByText('باز کردن دوباره'))
    expect(await screen.findByText('صبح')).toBeVisible()
  })
