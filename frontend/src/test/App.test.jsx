import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import axiosClient from '../api/axiosClient'
import App from '../App'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})

it.each([
  ['ADMIN', 'پنل مدیر'],
  ['LIBRARIAN', 'پنل کتابدار'],
  ['MEMBER', 'دسترسی به این بخش مجاز نیست'],
  ['RESEARCHER', 'دسترسی به این بخش مجاز نیست'],
  [null, 'ورود به حساب کاربری'],
])('checks dashboard access and navigation for %s', async (role, title) => {
  if (role) {
    localStorage.setItem('access_token', 'test-token')
    vi.spyOn(axiosClient, 'get').mockResolvedValue({ data: { role } })
  }
  window.history.replaceState({}, '', '/dashboard')
  render(<App />)
  const main = within(screen.getByRole('main'))
  expect(await main.findByRole('heading', { name: title })).toBeVisible()
  const panelLink = screen.queryByRole('link', { name: /^پنل / })
  if (role === 'ADMIN' || role === 'LIBRARIAN') {
    expect(panelLink).toHaveAttribute('href', '/dashboard')
    expect(main.getByRole('link', { name: 'افزودن منبع' })).toHaveAttribute('href', '/create-resource')
  } else {
    expect(panelLink).toBeNull()
  }
})

it('opens the login page from the application entry route with the shared header', () => {
  window.history.replaceState({}, '', '/login')
  try {
    render(<App />)
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('heading', {
      name: 'ورود به حساب کاربری',
    })).toBeVisible()
  } finally {
    window.history.replaceState({}, '', '/')
  }
})
