// Run with python manage.py test audit.reports_ui against an isolated Django database.
import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from '../App'

function openReport(token) {
  expect(window.location.hostname).toBe('127.0.0.1')
  localStorage.setItem('access_token', token)
  window.history.replaceState({}, '', '/dashboard/reports')
  render(<App />)
}

describe.skipIf(!process.env.REPORTS_TEST_URL)('Admin reports with live Django', () => {
  afterEach(() => {
    localStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  it('displays the real inventory and period counts, then filters out earlier events', async () => {
    openReport(process.env.REPORTS_TEST_ADMIN)
    const stats = () => within(screen.getByRole('region', { name: 'آمار کتابخانه' }))
    const values = () => ['کل کاربران', 'کل منابع', 'بازدید', 'شروع مطالعه', 'دانلود موفق'].map(label => {
      const field = stats().getByText(label)
      return field.closest('div').querySelector('strong').textContent
    })
    await screen.findByText('کتاب آزمون آمار', {}, { timeout: 5000 })
    await waitFor(() => expect(values()).toEqual(['۲', '۳', '۵', '۴', '۱']), { timeout: 5000 })
    expect(stats().getByText('۱ عنوان منتشرشده')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'امروز' }))
    fireEvent.click(screen.getByRole('button', { name: 'اعمال فیلتر' }))
    await screen.findByText('در این بازه موردی پیدا نشد.', {}, { timeout: 5000 })
    await waitFor(() => expect(values()).toEqual(['۲', '۳', '۰', '۰', '۰']), { timeout: 5000 })
    expect(screen.queryByText('کتاب آزمون آمار')).toBeNull()
  }, 15000)

  it('blocks direct member access and hides the reports navigation', async () => {
    openReport(process.env.REPORTS_TEST_MEMBER)
    expect(await screen.findByText('دسترسی به این بخش مجاز نیست', {}, { timeout: 5000 })).toBeVisible()
    expect(screen.queryByText('گزارش‌های مدیریتی')).toBeNull()
    expect(screen.queryByRole('region', { name: 'آمار کتابخانه' })).toBeNull()
  }, 10000)
})
