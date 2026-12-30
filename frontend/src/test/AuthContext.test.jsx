import React from 'react'
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthProvider, useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import axiosClient from '../api/axiosClient'

vi.mock('../api/axiosClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

describe('تست‌های جامع AuthContext و مدیریت توکن‌ها و دسترسی‌ها', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('۱. مقداردهی اولیه در حالت مهمان (Guest): هیچ توکنی وجود ندارد', () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })

    expect(result.current.user).toBeNull()
    expect(result.current.token).toBeNull()
    expect(result.current.isAuthenticated).toBe(false)
    expect(result.current.role).toBe('GUEST')
    expect(result.current.isLibrarian).toBe(false)
    expect(result.current.isAdmin).toBe(false)
  })

  it('۲. بارگذاری اطلاعات کاربر از LocalStorage با نقش کتابدار', () => {
    localStorage.setItem('access_token', 'mock_token_123')
    localStorage.setItem(
      'user_info',
      JSON.stringify({ username: 'librarian_user', role: 'LIBRARIAN' })
    )

    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })

    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.role).toBe('LIBRARIAN')
    expect(result.current.isLibrarian).toBe(true)
    expect(result.current.isAdmin).toBe(false)
  })

  it('۳. کاربر با نقش ADMIN دارای هر دو مجوز ادمین و کتابدار است', () => {
    localStorage.setItem('access_token', 'admin_token_456')
    localStorage.setItem('user_info', JSON.stringify({ username: 'admin_user', role: 'ADMIN' }))

    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })

    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.role).toBe('ADMIN')
    expect(result.current.isLibrarian).toBe(true)
    expect(result.current.isAdmin).toBe(true)
  })

  it('۴. عملیات لاگین موفق: توکن‌ها ذخیره شده و استیت کاربر به‌روزرسانی می‌شود', async () => {
    axiosClient.post.mockResolvedValueOnce({
      data: {
        access: 'new_access_token',
        refresh: 'new_refresh_token',
        user: { id: 1, username: 'mahtab', role: 'MEMBER', full_name: 'مهتاب مروج' },
      },
    })

    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })

    let res
    await act(async () => {
      res = await result.current.login('mahtab', 'Password123')
    })

    expect(res.success).toBe(true)
    expect(localStorage.getItem('access_token')).toBe('new_access_token')
    expect(localStorage.getItem('refresh_token')).toBe('new_refresh_token')
    expect(result.current.user.username).toBe('mahtab')
    expect(result.current.isAuthenticated).toBe(true)
  })

  it('۵. عملیات خروج (Logout): توکن‌ها و اطلاعات کاربر از LocalStorage پاک می‌شوند', async () => {
    localStorage.setItem('access_token', 'test_token')
    localStorage.setItem('user_info', JSON.stringify({ username: 'user1', role: 'MEMBER' }))

    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })
    expect(result.current.isAuthenticated).toBe(true)

    act(() => {
      result.current.logout()
    })

    expect(localStorage.getItem('access_token')).toBeNull()
    expect(localStorage.getItem('user_info')).toBeNull()
    expect(result.current.user).toBeNull()
    expect(result.current.isAuthenticated).toBe(false)
  })
})

it('keeps login errors inline and hides the server detail', async () => {
  localStorage.clear()
  axiosClient.post.mockRejectedValueOnce({ response: { status: 401, data: { detail: 'Invalid credentials' } } })
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })
  const response = await result.current.login('reader', 'wrong')
  expect(response.message).toMatch(/نادرست/)
  expect(toast.error).not.toHaveBeenCalled()
})

it('passes the server lock duration to the login form', async () => {
  localStorage.clear()
  axiosClient.post.mockRejectedValueOnce({ response: { status: 429, data: { code: 'login_locked', retry_after: 237 } } })
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })
  expect(await result.current.login('reader', 'wrong')).toEqual({ success: false, retryAfter: 237 })
})
