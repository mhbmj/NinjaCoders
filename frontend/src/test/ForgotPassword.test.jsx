import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BrowserRouter } from 'react-router-dom'
import ForgotPassword from '../pages/ForgotPassword'

// شبیه‌سازی هوک ناوبری React Router
const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

// شبیه‌سازی react-hot-toast
vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

describe('تست‌های جامع صفحه اختصاصی بازیابی رمز عبور (ForgotPassword Page)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const renderComponent = () => render(
    <BrowserRouter>
      <ForgotPassword />
    </BrowserRouter>
  )

  describe('۱. مرحله اول: ورود ایمیل یا نام کاربری', () => {
    it('متن راهنما بالای فیلد بدون کلمه سازمانی نمایش داده می‌شود', () => {
      renderComponent()

      expect(screen.getByText('بازیابی رمز عبور')).toBeInTheDocument()
      expect(
        screen.getByText('آدرس ایمیل یا نام کاربری خود را وارد نمایید تا دستورالعمل تنظیم مجدد رمز برای شما ارسال شود.')
      ).toBeInTheDocument()
      expect(screen.getByPlaceholderText('name@example.com')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /ارسال کد تایید/i })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /بازگشت به صفحه ورود/i })).toBeInTheDocument()
    })

    it('اگر فیلد خالی ارسال شود، پیام خطا نمایش داده می‌شود', () => {
      renderComponent()

      fireEvent.click(screen.getByRole('button', { name: /ارسال کد تایید/i }))
      expect(screen.getByText('وارد کردن آدرس ایمیل یا نام کاربری الزامی است.')).toBeInTheDocument()
    })

    it('با وارد کردن مقدار و کلیک، به مرحله دوم (ورود کد و رمز جدید) هدایت می‌شود', async () => {
      renderComponent()

      const input = screen.getByPlaceholderText('name@example.com')
      fireEvent.change(input, { target: { value: 'user@test.com' } })
      fireEvent.click(screen.getByRole('button', { name: /ارسال کد تایید/i }))

      await waitFor(() => {
        expect(screen.getByText(/کد ارسال شد به:/i)).toBeInTheDocument()
        expect(screen.getByText('user@test.com')).toBeInTheDocument()
      })
    })
  })

  describe('۲. مرحله دوم: تایید کد و تنظیم رمز جدید', () => {
    it('اعتبارسنجی کد تایید و رمز عبور جدید به درستی عمل می‌کند', async () => {
      renderComponent()

      // رفتن به مرحله ۲
      const input = screen.getByPlaceholderText('name@example.com')
      fireEvent.change(input, { target: { value: 'user@test.com' } })
      fireEvent.click(screen.getByRole('button', { name: /ارسال کد تایید/i }))

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /تنظیم رمز عبور جدید و ورود/i })).toBeInTheDocument()
      })

      // تلاش برای ثبت با فیلدهای خالی
      fireEvent.click(screen.getByRole('button', { name: /تنظیم رمز عبور جدید و ورود/i }))
      expect(await screen.findByText('وارد کردن کد تایید الزامی است.')).toBeInTheDocument()
    })

    it('دکمه تغییر به کاربر اجازه می‌دهد به مرحله اول بازگردد', async () => {
      renderComponent()

      const input = screen.getByPlaceholderText('name@example.com')
      fireEvent.change(input, { target: { value: 'user@test.com' } })
      fireEvent.click(screen.getByRole('button', { name: /ارسال کد تایید/i }))

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /تغییر/i })).toBeInTheDocument()
      })

      fireEvent.click(screen.getByRole('button', { name: /تغییر/i }))
      expect(screen.getByRole('button', { name: /ارسال کد تایید/i })).toBeInTheDocument()
    })
  })
})
