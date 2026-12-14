import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from '../App'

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
