import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { it, expect, vi } from 'vitest'
import ResourceDetail from '../pages/ResourceDetail'
import axiosClient from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../api/axiosClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

function open(data = {}, signedIn = true, status) {
  useAuth.mockReturnValue({ isAuthenticated: signedIn, loading: false })
  if (status) axiosClient.get.mockRejectedValueOnce({ response: { status } })
  else axiosClient.get.mockResolvedValueOnce({ data: { id: 8, title: 'اثر', status: 'published', ...data } })
  render(<MemoryRouter initialEntries={['/resources/8']}><Routes>
    <Route path="/resources/:id" element={<ResourceDetail />} />
  </Routes></MemoryRouter>)
}

it('guides guests to sign in', async () => {
  open({ access_policy: 'public' }, false)
  expect(await screen.findByText('وارد حساب شوید')).toHaveAttribute('href', '/login')
  expect(screen.getByText('دانلود')).toBeDisabled()
})

it('offers plans without assuming the user lacks a subscription', async () => {
  open({ access_policy: 'members', file_path: '/private.pdf' })
  expect(await screen.findByText('مشاهده طرح‌های اشتراک')).toHaveAttribute('href', '/subscriptions')
  expect(screen.getByText('مطالعه آنلاین')).toBeDisabled()
})

it('checks read and download independently', async () => {
  open({ access_policy: 'confidential', access: {
    online_read: { allowed: true }, download: { allowed: false, reason: 'permission_required' },
  }, online_read_url: '/api/resources/8/read/', download_url: '/file/8' })
  expect(await screen.findByRole('link', { name: 'مطالعه آنلاین' })).toHaveAttribute('href', '/resources/8/read')
  expect(screen.getByText('دانلود')).toBeDisabled()
  expect(screen.getByText(/برای دانلود مجوز اختصاصی/)).toBeVisible()
})

it.each(['javascript:alert(1)', '//other.example/file', '', undefined])('disables invalid download links %s', async url => {
  open({ access: { download: { allowed: true } }, download_link_url: url })
  expect(await screen.findByText('دانلود')).toBeDisabled()
})

it('requests a fresh link and retrieves the file with the authenticated client', async () => {
  open({ access: { download: { allowed: true }, online_read: { allowed: false, reason: 'subscription_required' } },
    download_link_url: '/api/resources/8/download-link/' })
  axiosClient.post.mockImplementation(async url => url === '/resources/8/download-link/'
    ? { data: { download_url: '/api/files/download/?token=ticket' } }
    : { status: 204 })
  axiosClient.get.mockResolvedValueOnce({ data: new Blob(['book']) })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:book')
  try {
    fireEvent.click(await screen.findByRole('button', { name: 'دانلود' }))
    expect(screen.getByText('مطالعه آنلاین')).toBeDisabled()
    await waitFor(() => expect(click).toHaveBeenCalledOnce())
    expect(axiosClient.get).toHaveBeenCalledWith('/files/download/', expect.objectContaining({
      responseType: 'blob', params: { token: 'ticket' },
    }))
    expect(screen.getByText('مشاهده طرح‌های اشتراک')).toBeVisible()
  } finally {
    click.mockRestore()
    create.mockRestore()
  }
})

it.each(['draft', 'archived'])('hides actions for %s', async status => {
  open({ status })
  await screen.findByText('اثر')
  expect(screen.queryByText('دانلود')).toBeNull()
})

it.each([[403, 'اجازه مشاهده این منبع را ندارید.'], [404, 'منبع پیدا نشد.']])('reports %s inline', async (status, message) => {
  open({}, true, status)
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.queryByText('دانلود')).toBeNull()
})
