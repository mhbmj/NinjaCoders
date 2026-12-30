import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import Login from '../pages/Login'

// شبیه‌سازی هوک ناوبری React Router
const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

// شبیه‌سازی هوک useAuth
const mockLogin = vi.fn()
vi.mock('../context/AuthContext', async () => {
  const actual = await vi.importActual('../context/AuthContext')
  return {
    ...actual,
    useAuth: () => ({
      login: mockLogin,
    }),
  }
})

describe('تست‌های جامع فرم ورود (Login Component)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    ['/dashboard/resources?page=2#books', '/dashboard/resources?page=2#books'],
    ['/create-resource', '/create-resource'],
    ['//example.org', '/'],
  ])('returns safely after login from %s', async (from, target) => {
    mockLogin.mockResolvedValueOnce({ success: true })
    const { container } = render(<MemoryRouter initialEntries={[{ pathname: '/login', state: { from } }]}><Login /></MemoryRouter>)
    fireEvent.change(container.querySelector('[name=username]'), { target: { value: 'reader' } })
    fireEvent.change(container.querySelector('[name=password]'), { target: { value: 'test' } })
    fireEvent.click(screen.getByRole('button', { name: 'ورود به سامانه' }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(target, { replace: true }))
  })

  const renderComponent = () => {
    const utils = render(
      <BrowserRouter>
        <Login />
      </BrowserRouter>
    )
    return {
      ...utils,
      usernameInput: utils.container.querySelector('input[name="username"]'),
      passwordInput: utils.container.querySelector('input[name="password"]'),
      submitButton: screen.getByRole('button', { name: /ورود به سامانه/i }),
    }
  }

  it('shows the remaining lock only for the affected login and re-enables it at expiry', async () => {
    mockLogin.mockResolvedValueOnce({ success: false, retryAfter: 300 })
    const { usernameInput, passwordInput, submitButton } = renderComponent()
    const start = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
    try {
      fireEvent.change(usernameInput, { target: { value: 'reader' } })
      fireEvent.change(passwordInput, { target: { value: 'incorrect' } })
      fireEvent.click(submitButton)
      expect(await screen.findByRole('timer')).toHaveTextContent('۰۵:۰۰')
      expect(submitButton).toBeDisabled()
      expect(passwordInput).toHaveValue('')
      fireEvent.change(usernameInput, { target: { value: 'other' } })
      expect(submitButton).toBeEnabled()
      fireEvent.change(usernameInput, { target: { value: 'Reader' } })
      expect(submitButton).toBeDisabled()
      clock.mockReturnValue(start + 300000)
      await waitFor(() => expect(submitButton).toBeEnabled(), { timeout: 2500 })
    } finally {
      clock.mockRestore()
    }
  })

  it('focuses the first invalid input only on submission', () => {
    const { usernameInput, passwordInput, submitButton } = renderComponent()
    fireEvent.click(submitButton)
    expect(usernameInput).toHaveFocus()
    fireEvent.change(usernameInput, { target: { value: 'test' } })
    expect(usernameInput).toHaveFocus()
    fireEvent.click(submitButton)
    expect(passwordInput).toHaveFocus()
  })

  it('۱. رندر اولیه: فیلدهای ورود، دکمه ورود و لینک ثبت‌نام به درستی نمایش داده می‌شوند', () => {
    const { usernameInput, passwordInput, submitButton } = renderComponent()

    expect(screen.getByText('ورود به حساب کاربری')).toBeInTheDocument()
    expect(usernameInput).toBeInTheDocument()
    expect(passwordInput).toBeInTheDocument()
    expect(submitButton).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /عضویت در کتابخانه/i })).toBeInTheDocument()
  })

  describe('۲. اعتبارسنجی ورودی‌های ورود (Login Client Validation)', () => {
    it('در صورت خالی بودن نام کاربری، پیام خطای الزامی بودن را نشان می‌دهد و لاگین فراخوانی نمی‌شود', async () => {
      const { submitButton } = renderComponent()
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('وارد کردن نام کاربری یا ایمیل الزامی است.')
      ).toBeInTheDocument()
      expect(mockLogin).not.toHaveBeenCalled()
    })

    it('در صورت خالی بودن رمز عبور، پیام خطای مربوطه را نشان می‌دهد و لاگین فراخوانی نمی‌شود', async () => {
      const { usernameInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: 'testuser' } })
      fireEvent.click(submitButton)

      expect(await screen.findByText('وارد کردن رمز عبور الزامی است.')).toBeInTheDocument()
      expect(mockLogin).not.toHaveBeenCalled()
    })

    it('اگر نام کاربری فقط فاصله (Space) باشد، آن را نامعتبر دانسته و خطا می‌دهد', async () => {
      const { usernameInput, passwordInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: '     ' } })
      fireEvent.change(passwordInput, { target: { value: 'ValidPass123' } })
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('وارد کردن نام کاربری یا ایمیل الزامی است.')
      ).toBeInTheDocument()
      expect(mockLogin).not.toHaveBeenCalled()
    })

    it('در صورت خالی بودن هر دو فیلد، هر دو پیام خطا ظاهر می‌شوند', async () => {
      const { submitButton } = renderComponent()
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('وارد کردن نام کاربری یا ایمیل الزامی است.')
      ).toBeInTheDocument()
      expect(await screen.findByText('وارد کردن رمز عبور الزامی است.')).toBeInTheDocument()
    })
  })

  describe('۳. قابلیت مشاهده و مخفی‌سازی رمز عبور', () => {
    it('کلیک روی آیکون چشم، وضعیت فیلد رمز را بین text و password جابجا می‌کند', () => {
      const { passwordInput } = renderComponent()
      const toggleBtn = passwordInput.parentElement.querySelector('button')

      expect(passwordInput).toHaveAttribute('type', 'password')

      fireEvent.click(toggleBtn)
      expect(passwordInput).toHaveAttribute('type', 'text')

      fireEvent.click(toggleBtn)
      expect(passwordInput).toHaveAttribute('type', 'password')
    })
  })

  describe('۴. پاک‌شدن پیام‌های خطا با شروع تایپ کاربر', () => {
    it('تایپ در فیلد نام کاربری دارای خطا، پیام خطا و کادر قرمز را برطرف می‌کند', async () => {
      const { usernameInput, submitButton } = renderComponent()
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('وارد کردن نام کاربری یا ایمیل الزامی است.')
      ).toBeInTheDocument()

      fireEvent.change(usernameInput, { target: { value: 'm' } })
      expect(
        screen.queryByText('وارد کردن نام کاربری یا ایمیل الزامی است.')
      ).not.toBeInTheDocument()
    })

    it('تایپ در فیلد رمز عبور دارای خطا، پیام خطای آن را پاک می‌کند', async () => {
      const { passwordInput, submitButton } = renderComponent()
      fireEvent.click(submitButton)

      expect(await screen.findByText('وارد کردن رمز عبور الزامی است.')).toBeInTheDocument()

      fireEvent.change(passwordInput, { target: { value: 'p' } })
      expect(screen.queryByText('وارد کردن رمز عبور الزامی است.')).not.toBeInTheDocument()
    })
  })

  describe('۵. سناریوی ورود موفق و ناموفق و مدیریت استیت در حال بارگذاری', () => {
    it('ورود موفق: نام کاربری تریم شده، تابع login فراخوانی شده و کاربر به صفحه اصلی هدایت می‌شود', async () => {
      mockLogin.mockResolvedValueOnce({ success: true })
      const { usernameInput, passwordInput, submitButton } = renderComponent()

      fireEvent.change(usernameInput, { target: { value: '  mahtab  ' } })
      fireEvent.change(passwordInput, { target: { value: 'Password123' } })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('mahtab', 'Password123')
        expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
      })
    })

    it('ورود ناموفق (رمز یا کاربر اشتباه): یک پیام کلی نشان می‌دهد و فیلدها را قرمز نمی‌کند', async () => {
      mockLogin.mockResolvedValueOnce({ success: false, error: 'نام کاربری یا رمز عبور نادرست است.' })
      const { usernameInput, passwordInput, submitButton } = renderComponent()

      fireEvent.change(usernameInput, { target: { value: 'wrong_user' } })
      fireEvent.change(passwordInput, { target: { value: 'wrong_pass' } })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('wrong_user', 'wrong_pass')
      })

      expect(await screen.findByRole('alert')).toHaveTextContent('نام کاربری، ایمیل یا رمز عبور نادرست است.')
      expect(usernameInput).not.toHaveClass('border-rose-500')
      expect(passwordInput).not.toHaveClass('border-rose-500')
    })

    it('در حین فراخوانی API لاگین، دکمه غیرفعال شده تا از ارسال تکراری جلوگیری شود', async () => {
      // ایجاد یک پرامیس معلق برای تست حالت لودینگ
      let resolveLogin
      mockLogin.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLogin = resolve
          })
      )

      const { usernameInput, passwordInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: 'mahtab' } })
      fireEvent.change(passwordInput, { target: { value: 'pass123' } })
      fireEvent.click(submitButton)

      // در زمان انتظار پاسخ سرور، دکمه باید disable باشد
      expect(submitButton).toBeDisabled()

      // حل کردن پرامیس
      resolveLogin({ success: true })
      await waitFor(() => {
        expect(submitButton).not.toBeDisabled()
      })
    })
  })

  describe('۶. فرآیند فراموشی رمز عبور (Forgot Password)', () => {
    it('لینک فراموشی رمز عبور به صفحه اختصاصی بازیابی رمز عبور متصل است', () => {
      renderComponent()

      const forgotLink = screen.getByRole('link', { name: /فراموشی رمز عبور؟/i })
      expect(forgotLink).toBeInTheDocument()
      expect(forgotLink).toHaveAttribute('href', '/forgot-password')
    })
  })
})
