import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Navbar from '../components/Navbar'
import { useAuth } from '../context/AuthContext'
import { ThemeProvider } from '../context/ThemeContext'

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }))

it('keeps admin actions in one profile menu and closes it on search focus', () => {
  useAuth.mockReturnValue({ user: { username: 'admin' }, role: 'ADMIN', isAuthenticated: true, isLibrarian: true })
  render(<MemoryRouter><ThemeProvider><Navbar /></ThemeProvider></MemoryRouter>)
  const button = screen.getByRole('button', { name: 'باز کردن منو' })
  expect(button).toHaveTextContent('admin')
  fireEvent.click(button)
  const nav = within(screen.getByRole('navigation'))
  expect(nav.getByRole('link', { name: 'پنل مدیر' })).toHaveAttribute('href', '/dashboard')
  expect(nav.getByRole('link', { name: 'اشتراک من' })).toHaveAttribute('href', '/subscriptions')
  fireEvent.focus(screen.getByRole('combobox'))
  expect(button).toHaveAttribute('aria-expanded', 'false')
})

it('opens the librarian menu, restores focus on Escape and signs out', () => {
  const logout = vi.fn()
  useAuth.mockReturnValue({ user: { username: 'test' }, role: 'LIBRARIAN', isAuthenticated: true, isLibrarian: true, logout })
  render(<MemoryRouter><ThemeProvider><Navbar /></ThemeProvider></MemoryRouter>)
  const button = screen.getByRole('button', { name: 'باز کردن منو' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  const nav = within(screen.getByRole('navigation'))
  expect(nav.getByText('کتابدار')).toBeInTheDocument()
  expect(nav.getByRole('link', { name: 'افزودن منبع' })).toHaveAttribute('href', '/create-resource')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(button).toHaveFocus()
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  fireEvent.click(nav.getByRole('button', { name: 'خروج از حساب' }))
  expect(logout).toHaveBeenCalledOnce()
  expect(button).toHaveAttribute('aria-expanded', 'false')
})
