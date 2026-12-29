import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import FeedbackPanel from '../components/FeedbackPanel'
import ForgotPassword from '../pages/ForgotPassword'

it('announces empty and forbidden states without a server retry', () => {
  const { rerender } = render(<FeedbackPanel message="نتیجه‌ای پیدا نشد." />)
  expect(screen.getByRole('status')).toHaveTextContent('نتیجه‌ای پیدا نشد.')
  rerender(<FeedbackPanel kind="forbidden" message="دسترسی ندارید." onRetry={vi.fn()} />)
  expect(screen.getByRole('alert')).toHaveTextContent('دسترسی ندارید.')
  expect(screen.queryByRole('button')).toBeNull()
})

it('retries with the keyboard without submitting an enclosing form', async () => {
  const user = userEvent.setup()
  const retry = vi.fn()
  const submit = vi.fn(event => event.preventDefault())
  render(<form onSubmit={submit}><FeedbackPanel kind="error" message="خطا" onRetry={retry} /></form>)
  await user.tab()
  expect(screen.getByRole('button', { name: 'تلاش دوباره' })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(retry).toHaveBeenCalledOnce()
  expect(submit).not.toHaveBeenCalled()
})

it('focuses the invalid recovery field and links its validation message', () => {
  render(<MemoryRouter><ForgotPassword /></MemoryRouter>)
  const input = screen.getByRole('textbox', { name: /نام کاربری یا ایمیل/ })
  fireEvent.submit(input.form)
  expect(input).toHaveFocus()
  expect(input).toHaveAccessibleDescription(/الزامی است/)
  fireEvent.change(input, { target: { value: 'sample' } })
  expect(input).not.toHaveAttribute('aria-describedby')
})
