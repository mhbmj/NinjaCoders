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
  const button = screen.getByRole('button', { name: /باز کردن منو/ })
  expect(button).toHaveTextContent('admin')
  fireEvent.click(button)
  const nav = within(screen.getByRole('navigation'))
  expect(nav.getByRole('link', { name: 'کاتالوگ' })).toHaveAttribute('href', '/resources')
  expect(nav.getByRole('link', { name: 'پنل مدیر' })).toHaveAttribute('href', '/dashboard')
  expect(nav.getByRole('link', { name: 'اشتراک من' })).toHaveAttribute('href', '/subscriptions')
  fireEvent.focus(screen.getByRole('combobox'))
  expect(button).toHaveAttribute('aria-expanded', 'false')
})

it('opens the librarian menu, restores focus on Escape and signs out', () => {
  const logout = vi.fn()
  useAuth.mockReturnValue({ user: { username: 'test' }, role: 'LIBRARIAN', isAuthenticated: true, isLibrarian: true, logout })
  render(<MemoryRouter><ThemeProvider><Navbar /></ThemeProvider></MemoryRouter>)
  const button = screen.getByRole('button', { name: /باز کردن منو/ })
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

it('keeps the home logo unhighlighted and the catalog inside the guest menu', () => {
  useAuth.mockReturnValue({ isAuthenticated: false })
  render(<MemoryRouter><ThemeProvider><Navbar /></ThemeProvider></MemoryRouter>)
  const logo = screen.getByRole('link', { name: 'کتابخانه دیجیتال' })
  expect(logo).toHaveAttribute('href', '/')
  expect(logo).not.toHaveAttribute('aria-current')
  const menu = screen.getByRole('navigation', { hidden: true })
  expect(menu).toHaveClass('hidden')
  const button = screen.getByRole('button', { name: /ورود و عضویت/ })
  fireEvent.click(button)
  expect(menu).not.toHaveClass('hidden')
  const catalog = screen.getByRole('link', { name: 'کاتالوگ' })
  expect(menu).toContainElement(catalog)
  fireEvent.click(catalog)
  expect(button).toHaveAttribute('aria-expanded', 'false')
})

it('marks the catalog inside the menu on book pages', () => {
  useAuth.mockReturnValue({ isAuthenticated: false })
  render(<MemoryRouter initialEntries={['/resources/8']}><ThemeProvider><Navbar /></ThemeProvider></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: /باز کردن منو/ }))
  const link = within(screen.getByRole('navigation')).getByRole('link', { name: 'کاتالوگ' })
  expect(link).toHaveAttribute('href', '/resources')
  expect(link).toHaveAttribute('aria-current', 'page')
})
