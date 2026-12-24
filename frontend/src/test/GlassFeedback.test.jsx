import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import toast from 'react-hot-toast'
import GlassToaster from '../components/GlassToaster'
import ConfirmDialog from '../components/ConfirmDialog'

afterEach(() => act(() => { toast.remove() }))

it('displays the message, countdown and manual dismissal', () => {
  render(<GlassToaster />)
  act(() => { toast.success('عملیات موفق') })
  const notice = screen.getByText('عملیات موفق').closest('.glass-notice')
  expect(notice.querySelector('.notice-time').style.animationDuration).toBe('3500ms')
  fireEvent.click(screen.getByRole('button', { name: 'بستن پیام' }))
  expect(notice).toHaveAttribute('data-visible', 'false')
})

it('dismisses on cancel and blocks dismissal while submitting', () => {
  const cancel = vi.fn()
  const view = busy => <ConfirmDialog title="حذف" action="تأیید" busy={busy} onCancel={cancel}>حذف شود؟</ConfirmDialog>
  const { rerender, unmount } = render(view(false))
  const dialog = screen.getByRole('dialog')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(cancel).toHaveBeenCalledTimes(1)
  rerender(view(true))
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  fireEvent.click(dialog)
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(document.body.style.overflow).toBe('hidden')
  unmount()
  expect(document.body.style.overflow).toBe('')
})
