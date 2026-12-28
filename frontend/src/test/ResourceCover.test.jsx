import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import axiosClient from '../api/axiosClient'
import ResourceCover from '../components/ResourceCover'
import { useAuth } from '../context/AuthContext'

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }))

const path = '/media/resource_covers/book.jpg'
const cover = <ResourceCover src={'http://localhost:8000' + path} alt="Book" fallback="Unavailable" />
const originalAdapter = axiosClient.defaults.adapter

beforeEach(() => {
  useAuth.mockReturnValue({ isAuthenticated: true, user: { id: 1, role: 'ADMIN' } })
  localStorage.setItem('access_token', 'admin-token')
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:cover')
    static revokeObjectURL = vi.fn()
  })
  axiosClient.defaults.adapter = vi.fn(async config => ({
    status: 200, config, data: new Blob(['cover'], { type: 'image/jpeg' }),
  }))
})

afterEach(() => {
  axiosClient.defaults.adapter = originalAdapter
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('sends the admin token to the cover endpoint and removes the private image on logout', async () => {
  const { rerender } = render(cover)
  expect(await screen.findByRole('img')).toHaveAttribute('src', 'blob:cover')
  const [request] = axiosClient.defaults.adapter.mock.calls[0]
  expect(request.url).toBe(window.location.origin + path)
  expect(request.headers.Authorization).toBe('Bearer admin-token')
  expect(request.responseType).toBe('blob')

  localStorage.clear()
  useAuth.mockReturnValue({ isAuthenticated: false })
  rerender(<ResourceCover src={'http://localhost:8000' + path} alt="Book" fallback="Unavailable" />)
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cover')
  expect(screen.getByRole('img')).toHaveAttribute('src', window.location.origin + path)
  fireEvent.error(screen.getByRole('img'))
  expect(screen.getByText('Unavailable')).toBeVisible()
  expect(axiosClient.defaults.adapter).toHaveBeenCalledTimes(1)
})

it('shows the fallback when the server denies preview without retrying anonymously', async () => {
  axiosClient.defaults.adapter.mockRejectedValueOnce({ response: { status: 404 } })
  render(cover)
  expect(await screen.findByText('Unavailable')).toBeVisible()
  expect(screen.queryByRole('img')).toBeNull()
  expect(URL.createObjectURL).not.toHaveBeenCalled()
})

it('never sends a token to an origin supplied by the resource', async () => {
  render(<ResourceCover src={'https://other.example' + path} />)
  await waitFor(() => expect(axiosClient.defaults.adapter).toHaveBeenCalled())
  expect(axiosClient.defaults.adapter.mock.calls[0][0].url).toBe(window.location.origin + path)
})
