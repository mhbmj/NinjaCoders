import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BrowserRouter } from 'react-router-dom'
import Register from '../pages/Register'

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
const mockRegister = vi.fn()
vi.mock('../context/AuthContext', async () => {
  const actual = await vi.importActual('../context/AuthContext')
  return {
    ...actual,
    useAuth: () => ({
      register: mockRegister,
    }),
  }
})

// شبیه‌سازی react-hot-toast
vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

describe('تست‌های جامع فرم ثبت‌نام دو مرحله‌ای (Multi-Step Register Component)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const renderComponent = () => {
    const utils = render(
      <BrowserRouter>
        <Register />
      </BrowserRouter>
    )
    return {
      ...utils,
      getIdentifierInput: () => utils.container.querySelector('input[name="identifier"]'),
      getContinueButton: () => screen.getByRole('button', { name: /ادامه/i }),
      getFirstNameInput: () => utils.container.querySelector('input[name="first_name"]'),
      getLastNameInput: () => utils.container.querySelector('input[name="last_name"]'),
      getUsernameInput: () => utils.container.querySelector('input[name="username"]'),
      getPasswordInput: () => utils.container.querySelector('input[name="password"]'),
      getConfirmPasswordInput: () => utils.container.querySelector('input[name="confirmPassword"]'),
      getSubmitButton: () => screen.getByRole('button', { name: /تکمیل و ساخت حساب کاربری/i }),
    }
  }

  // تابع کمکی برای رفتن سریع به مرحله دوم با ایمیل معتبر
  const goToStep2 = (utils, email = 'user@example.com') => {
    fireEvent.change(utils.getIdentifierInput(), { target: { value: email } })
    fireEvent.click(utils.getContinueButton())
  }

  it.each(['OrdinaryLettersAlone', '123456789!', ' ShinyDays48', 'a1'.repeat(65)])(
    'rejects invalid passwords before contacting the server (%#)', value => {
      const ui = renderComponent()
      goToStep2(ui)
      fireEvent.change(ui.getUsernameInput(), { target: { value: 'reader' } })
      for (const input of [ui.getPasswordInput(), ui.getConfirmPasswordInput()]) {
        fireEvent.change(input, { target: { value } })
      }
      fireEvent.click(ui.getSubmitButton())
      expect(ui.getPasswordInput()).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByText('خیلی ضعیف')).toBeInTheDocument()
      expect(mockRegister).not.toHaveBeenCalled()
    },
  )

  it('moves focus between steps, errors and contact editing', () => {
    const ui = renderComponent()
    fireEvent.click(ui.getContinueButton())
    expect(ui.getIdentifierInput()).toHaveFocus()
    goToStep2(ui)
    expect(ui.getFirstNameInput()).toHaveFocus()
    fireEvent.click(ui.getSubmitButton())
    expect(ui.getUsernameInput()).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'ویرایش ایمیل' }))
    expect(ui.getIdentifierInput()).toHaveFocus()
    fireEvent.click(screen.getByText('ثبت‌نام با موبایل'))
    expect(ui.getIdentifierInput()).toHaveFocus()
  })

  it('submits a separate email and normalized phone and focuses the server error', async () => {
    const ui = renderComponent()
    fireEvent.click(screen.getByText('ثبت‌نام با موبایل'))
    goToStep2(ui, '۰۹۱۲۳۴۵۶۷۸۹')
    const email = screen.getByLabelText(/آدرس ایمیل/)
    expect(email).toHaveFocus()
    fireEvent.click(ui.getSubmitButton())
    expect(email).toHaveAccessibleDescription(/الزامی/)
    expect(mockRegister).not.toHaveBeenCalled()
    fireEvent.change(email, { target: { value: 'sample@example.org' } })
    fireEvent.change(ui.getUsernameInput(), { target: { value: 'reader' } })
    for (const field of [ui.getPasswordInput(), ui.getConfirmPasswordInput()]) {
      fireEvent.change(field, { target: { value: 'Secret123!' } })
    }
    mockRegister.mockResolvedValueOnce({ success: false, fieldErrors: { email: ['ایمیل تکراری است.'] } })
    fireEvent.click(ui.getSubmitButton())
    expect(await screen.findByText('ایمیل تکراری است.')).toBeVisible()
    expect(email).toHaveFocus()
    expect(mockRegister).toHaveBeenCalledWith(expect.objectContaining({
      email: 'sample@example.org', phone_number: '09123456789',
    }))
  })

  describe('۱. مرحله اول: ورود ایمیل یا شماره موبایل (Step 1)', () => {
    it('رندر اولیه: فیلد ایمیل با برچسب شناور و دکمه ادامه نمایش داده می‌شود', () => {
      const utils = renderComponent()

      expect(screen.getByText('ثبت‌نام و ساخت حساب کاربری')).toBeInTheDocument()
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
      expect(screen.getByLabelText(/آدرس ایمیل/)).toBe(utils.getIdentifierInput())
      expect(utils.getIdentifierInput()).toBeInTheDocument()
      expect(utils.getContinueButton()).toBeInTheDocument()
      expect(screen.getByText('ثبت‌نام با موبایل')).toBeInTheDocument()
      expect(screen.getByText('ثبت‌نام با گوگل')).toBeInTheDocument()
    })

    it('اگر ایمیل خالی باشد، خطای الزامی بودن می‌دهد', async () => {
      const utils = renderComponent()
      fireEvent.click(utils.getContinueButton())

      expect(await screen.findByText('وارد کردن آدرس ایمیل الزامی است.')).toBeInTheDocument()
    })

    it('اگر فرمت ایمیل نامعتبر باشد، خطا می‌دهد', async () => {
      const utils = renderComponent()
      fireEvent.change(utils.getIdentifierInput(), { target: { value: 'invalid-email' } })
      fireEvent.click(utils.getContinueButton())

      expect(
        await screen.findByText('فرمت آدرس ایمیل معتبر نیست (مثال: example@email.com).')
      ).toBeInTheDocument()
    })

    it('امکان تغییر به ثبت‌نام با شماره موبایل و اعتبارسنجی شماره همراه وجود دارد', async () => {
      const utils = renderComponent()

      // کلیک روی سوئیچ به موبایل
      fireEvent.click(screen.getByText('ثبت‌نام با موبایل'))
      expect(screen.getByText('شماره موبایل')).toBeInTheDocument()

      // ارسال شماره نامعتبر
      fireEvent.change(utils.getIdentifierInput(), { target: { value: '12345' } })
      fireEvent.click(utils.getContinueButton())
      expect(
        await screen.findByText('شماره موبایل باید با ۰۹ شروع شده و ۱۱ رقم باشد.')
      ).toBeInTheDocument()

      // ارسال شماره معتبر
      fireEvent.change(utils.getIdentifierInput(), { target: { value: '09123456789' } })
      fireEvent.click(utils.getContinueButton())
      expect(await screen.findByText('تکمیل مشخصات حساب')).toBeInTheDocument()
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
    })

    it('با وارد کردن ایمیل معتبر، به مرحله دوم هدایت می‌شود', async () => {
      const utils = renderComponent()
      goToStep2(utils, 'mahtab@university.ac.ir')

      expect(await screen.findByText('تکمیل مشخصات حساب')).toBeInTheDocument()
      expect(screen.getByText('mahtab@university.ac.ir')).toBeInTheDocument()
    })
  })

  describe('۲. مرحله دوم: اطلاعات هویتی و نام کاربری (Step 2)', () => {
    it('دکمه ویرایش امکان بازگشت به مرحله اول را فراهم می‌کند', async () => {
      const utils = renderComponent()
      goToStep2(utils, 'mahtab@test.com')

      const editBtn = screen.getByRole('button', { name: /ویرایش/i })
      fireEvent.click(editBtn)

      expect(screen.getByText('ثبت‌نام و ساخت حساب کاربری')).toBeInTheDocument()
    })

    it('اگر نام کاربری خالی باشد، خطا می‌دهد', async () => {
      const utils = renderComponent()
      goToStep2(utils)

      fireEvent.click(utils.getSubmitButton())
      expect(await screen.findByText('وارد کردن نام کاربری الزامی است.')).toBeInTheDocument()
    })

    it('اگر نام کاربری با حروف فارسی وارد شود، خطای انگلیسی بودن کاراکترها را می‌دهد', async () => {
      const utils = renderComponent()
      goToStep2(utils)

      fireEvent.change(utils.getUsernameInput(), { target: { value: 'مهتاب' } })
      fireEvent.click(utils.getSubmitButton())

      expect(
        await screen.findByText('نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و زیرخط (_) باشد.')
      ).toBeInTheDocument()
    })

    it('اگر طول نام کاربری کمتر از ۳ کاراکتر باشد، خطا می‌دهد', async () => {
      const utils = renderComponent()
      goToStep2(utils)

      fireEvent.change(utils.getUsernameInput(), { target: { value: 'ab' } })
      fireEvent.click(utils.getSubmitButton())

      expect(await screen.findByText('نام کاربری باید حداقل ۳ کاراکتر باشد.')).toBeInTheDocument()
    })
  })

  describe('۳. اعتبارسنجی رمز عبور و نوار پویای قدرت رمز', () => {
    it('اگر رمز عبور کمتر از ۸ کاراکتر باشد، خطا می‌دهد', async () => {
      const utils = renderComponent()
      goToStep2(utils)

      fireEvent.change(utils.getPasswordInput(), { target: { value: '12345' } })
      fireEvent.click(utils.getSubmitButton())

      expect(await screen.findByText('رمز عبور باید حداقل ۸ کاراکتر باشد.')).toBeInTheDocument()
    })

    it('اگر تکرار رمز عبور مطابقت نداشته باشد، خطا می‌دهد', async () => {
      const utils = renderComponent()
      goToStep2(utils)

      fireEvent.change(utils.getPasswordInput(), { target: { value: 'Password123' } })
      fireEvent.change(utils.getConfirmPasswordInput(), { target: { value: 'DifferentPass' } })
      fireEvent.click(utils.getSubmitButton())

      expect(
        await screen.findByText('تکرار رمز عبور با رمز عبور اصلی مطابقت ندارد.')
      ).toBeInTheDocument()
    })

    it('نوار پویای قدرت رمز برای رمز ساده «خیلی ضعیف» و برای رمز ترکیبی «بسیار قوی» نشان می‌دهد', () => {
      const utils = renderComponent()
      goToStep2(utils)

      // رمز خیلی ضعیف
      fireEvent.change(utils.getPasswordInput(), { target: { value: 'abc' } })
      expect(screen.getByText('خیلی ضعیف')).toBeInTheDocument()

      // رمز بسیار قوی
      fireEvent.change(utils.getPasswordInput(), { target: { value: 'P@ssw0rd12345!' } })
      expect(screen.getByText('بسیار قوی')).toBeInTheDocument()
    })

    it('دکمه چشم مشاهده رمز عبور و تکرار آن به طور مستقل کار می‌کنند', () => {
      const utils = renderComponent()
      goToStep2(utils)

      const eyeButtons = utils.container.querySelectorAll('button[type="button"]')
      // دکمه‌های چشم فیلدهای رمز و تکرار رمز
      expect(utils.getPasswordInput()).toHaveAttribute('type', 'password')
      expect(utils.getConfirmPasswordInput()).toHaveAttribute('type', 'password')

      fireEvent.click(eyeButtons[1]) // دکمه چشم اول
      expect(utils.getPasswordInput()).toHaveAttribute('type', 'text')
      expect(utils.getConfirmPasswordInput()).toHaveAttribute('type', 'password')
    })
  })

  describe('۴. تکمیل موفقیت‌آمیز ثبت‌نام نهایی', () => {
    it('با تکمیل تمام فیلدهای مرحله ۱ و ۲، درخواست به سرور ارسال شده و به صفحه ورود هدایت می‌شود', async () => {
      mockRegister.mockResolvedValueOnce({ success: true })
      const utils = renderComponent()

      // مرحله اول
      goToStep2(utils, 'mahtab@example.com')

      // مرحله دوم
      fireEvent.change(utils.getFirstNameInput(), { target: { value: 'مهتاب' } })
      fireEvent.change(utils.getLastNameInput(), { target: { value: 'مروج' } })
      fireEvent.change(utils.getUsernameInput(), { target: { value: 'mahtab_m' } })
      fireEvent.change(utils.getPasswordInput(), { target: { value: 'Secret1234!' } })
      fireEvent.change(utils.getConfirmPasswordInput(), { target: { value: 'Secret1234!' } })

      fireEvent.click(utils.getSubmitButton())

      await waitFor(() => {
        expect(mockRegister).toHaveBeenCalledWith({
          first_name: 'مهتاب',
          last_name: 'مروج',
          username: 'mahtab_m',
          email: 'mahtab@example.com',
          phone_number: '',
          password: 'Secret1234!',
        })
        expect(mockNavigate).toHaveBeenCalledWith('/login')
      })
    })
  })
})
