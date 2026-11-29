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

describe('تست‌های جامع فرم ثبت‌نام (Register Component)', () => {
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
      firstNameInput: utils.container.querySelector('input[name="first_name"]'),
      lastNameInput: utils.container.querySelector('input[name="last_name"]'),
      usernameInput: utils.container.querySelector('input[name="username"]'),
      emailInput: utils.container.querySelector('input[name="email"]'),
      passwordInput: utils.container.querySelector('input[name="password"]'),
      confirmPasswordInput: utils.container.querySelector('input[name="confirmPassword"]'),
      submitButton: screen.getByRole('button', { name: /ثبت‌نام در سامانه/i }),
    }
  }

  it('۱. رندر اولیه: تمام فیلدها و دکمه ثبت‌نام به درستی در صفحه قرار دارند', () => {
    const { firstNameInput, lastNameInput, usernameInput, emailInput, passwordInput, confirmPasswordInput, submitButton } =
      renderComponent()

    expect(screen.getByText('ثبت‌نام کاربر جدید')).toBeInTheDocument()
    expect(firstNameInput).toBeInTheDocument()
    expect(lastNameInput).toBeInTheDocument()
    expect(usernameInput).toBeInTheDocument()
    expect(emailInput).toBeInTheDocument()
    expect(passwordInput).toBeInTheDocument()
    expect(confirmPasswordInput).toBeInTheDocument()
    expect(submitButton).toBeInTheDocument()

    // نوار سنجش قدرت رمز در ابتدا نباید نمایش داده شود
    expect(screen.queryByText(/میزان سختی رمز:/i)).not.toBeInTheDocument()
  })

  describe('۲. اعتبارسنجی نام کاربری (Username Validation)', () => {
    it('اگر نام کاربری خالی باشد، خطای الزامی بودن می‌دهد', async () => {
      const { submitButton } = renderComponent()
      fireEvent.click(submitButton)

      expect(await screen.findByText('وارد کردن نام کاربری الزامی است.')).toBeInTheDocument()
    })

    it('اگر نام کاربری با حروف فارسی وارد شود، خطای غیرمجاز بودن حروف می‌دهد', async () => {
      const { usernameInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: 'مهتاب' } })
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و زیرخط (_) باشد.')
      ).toBeInTheDocument()
    })

    it('اگر نام کاربری دارای فاصله یا کاراکترهای نامعتبر باشد، خطا می‌دهد', async () => {
      const { usernameInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: 'mahtab user!' } })
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و زیرخط (_) باشد.')
      ).toBeInTheDocument()
    })

    it('اگر نام کاربری کمتر از ۳ کاراکتر باشد، خطا می‌دهد', async () => {
      const { usernameInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: 'ab' } })
      fireEvent.click(submitButton)

      expect(await screen.findByText('نام کاربری باید حداقل ۳ کاراکتر باشد.')).toBeInTheDocument()
    })

    it('نام کاربری انگلیسی با اعداد و زیرخط بدون خطا پذیرفته می‌شود', async () => {
      const { usernameInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: 'mahtab_123' } })
      fireEvent.click(submitButton)

      expect(
        screen.queryByText('نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و زیرخط (_) باشد.')
      ).not.toBeInTheDocument()
    })
  })

  describe('۳. اعتبارسنجی آدرس ایمیل (Email Validation)', () => {
    it('اگر ایمیل خالی باشد، خطای الزامی بودن می‌دهد', async () => {
      const { usernameInput, submitButton } = renderComponent()
      fireEvent.change(usernameInput, { target: { value: 'valid_user' } })
      fireEvent.click(submitButton)

      expect(await screen.findByText('وارد کردن آدرس ایمیل الزامی است.')).toBeInTheDocument()
    })

    it('اگر فرمت ایمیل بدون @ یا بدون دامنه باشد، خطا می‌دهد', async () => {
      const { emailInput, submitButton } = renderComponent()
      fireEvent.change(emailInput, { target: { value: 'invalid-email-format' } })
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('فرمت آدرس ایمیل وارد شده معتبر نیست (مثال: user@example.com).')
      ).toBeInTheDocument()
    })

    it('اگر ایمیل معتبر باشد، خطای فرمت ایمیل ایجاد نمی‌شود', async () => {
      const { emailInput, submitButton } = renderComponent()
      fireEvent.change(emailInput, { target: { value: 'test.user@university.ac.ir' } })
      fireEvent.click(submitButton)

      expect(
        screen.queryByText('فرمت آدرس ایمیل وارد شده معتبر نیست (مثال: user@example.com).')
      ).not.toBeInTheDocument()
    })
  })

  describe('۴. اعتبارسنجی رمز عبور و تطابق تکرار آن (Password Validation)', () => {
    it('اگر رمز عبور خالی باشد، خطا می‌دهد', async () => {
      const { emailInput, submitButton } = renderComponent()
      fireEvent.change(emailInput, { target: { value: 'user@test.com' } })
      fireEvent.click(submitButton)

      expect(await screen.findByText('وارد کردن رمز عبور الزامی است.')).toBeInTheDocument()
    })

    it('اگر طول رمز عبور کمتر از ۸ کاراکتر باشد، خطا می‌دهد', async () => {
      const { passwordInput, submitButton } = renderComponent()
      fireEvent.change(passwordInput, { target: { value: '1234567' } })
      fireEvent.click(submitButton)

      expect(await screen.findByText('رمز عبور باید حداقل ۸ کاراکتر باشد.')).toBeInTheDocument()
    })

    it('اگر تکرار رمز عبور خالی باشد، خطا می‌دهد', async () => {
      const { passwordInput, submitButton } = renderComponent()
      fireEvent.change(passwordInput, { target: { value: 'Password123' } })
      fireEvent.click(submitButton)

      expect(await screen.findByText('تکرار رمز عبور الزامی است.')).toBeInTheDocument()
    })

    it('اگر تکرار رمز عبور با رمز عبور مطابقت نداشته باشد، خطای عدم تطابق می‌دهد', async () => {
      const { passwordInput, confirmPasswordInput, submitButton } = renderComponent()
      fireEvent.change(passwordInput, { target: { value: 'Password123' } })
      fireEvent.change(confirmPasswordInput, { target: { value: 'DifferentPass123' } })
      fireEvent.click(submitButton)

      expect(
        await screen.findByText('تکرار رمز عبور با رمز عبور اصلی مطابقت ندارد.')
      ).toBeInTheDocument()
    })
  })

  describe('۵. سنجش میزان سختی رمز عبور (Password Strength Meter)', () => {
    it('رمز کوتاه یا تک‌کاراکتری را «خیلی ضعیف» می‌داند', () => {
      const { passwordInput } = renderComponent()
      fireEvent.change(passwordInput, { target: { value: 'abc' } })
      expect(screen.getByText('خیلی ضعیف')).toBeInTheDocument()
    })

    it('رمز ۸ کاراکتری شامل حروف و عدد را «متوسط» می‌داند', () => {
      const { passwordInput } = renderComponent()
      fireEvent.change(passwordInput, { target: { value: 'abcdefg1' } })
      expect(screen.getByText('متوسط')).toBeInTheDocument()
    })

    it('رمز دارای حروف کوچک، بزرگ و اعداد را «قوی» می‌داند', () => {
      const { passwordInput } = renderComponent()
      fireEvent.change(passwordInput, { target: { value: 'Pass1234' } })
      expect(screen.getByText('قوی')).toBeInTheDocument()
    })

    it('رمز بالای ۱۰ کاراکتر با حروف بزرگ، کوچک، عدد و نماد خاص را «بسیار قوی» می‌داند', () => {
      const { passwordInput } = renderComponent()
      fireEvent.change(passwordInput, { target: { value: 'P@ssw0rd1234!' } })
      expect(screen.getByText('بسیار قوی')).toBeInTheDocument()
    })
  })

  describe('۶. دکمه‌های مشاهده و مخفی‌سازی رمز عبور (Password Visibility Toggle)', () => {
    it('کلیک روی دکمه چشم فیلد رمز، نوع اینپوت را بین password و text تغییر می‌دهد', () => {
      const { passwordInput, container } = renderComponent()
      const eyeButtons = container.querySelectorAll('button[type="button"]')

      expect(passwordInput).toHaveAttribute('type', 'password')

      // کلیک برای نمایش رمز
      fireEvent.click(eyeButtons[0])
      expect(passwordInput).toHaveAttribute('type', 'text')

      // کلیک مجدد برای مخفی‌سازی
      fireEvent.click(eyeButtons[0])
      expect(passwordInput).toHaveAttribute('type', 'password')
    })

    it('دکمه چشم فیلد تکرار رمز عبور مستقل از فیلد اول عمل می‌کند', () => {
      const { passwordInput, confirmPasswordInput, container } = renderComponent()
      const eyeButtons = container.querySelectorAll('button[type="button"]')

      expect(confirmPasswordInput).toHaveAttribute('type', 'password')
      expect(passwordInput).toHaveAttribute('type', 'password')

      // نمایش تکرار رمز
      fireEvent.click(eyeButtons[1])
      expect(confirmPasswordInput).toHaveAttribute('type', 'text')
      expect(passwordInput).toHaveAttribute('type', 'password')
    })
  })

  describe('۷. پاک شدن خودکار پیام خطا به محض تایپ مجدد کاربر', () => {
    it('با شروع تایپ در فیلد دارای خطا، پیام خطا بلافاصله ناپدید می‌شود', async () => {
      const { usernameInput, submitButton } = renderComponent()

      fireEvent.click(submitButton)
      expect(await screen.findByText('وارد کردن نام کاربری الزامی است.')).toBeInTheDocument()

      // شروع تایپ
      fireEvent.change(usernameInput, { target: { value: 'm' } })
      expect(screen.queryByText('وارد کردن نام کاربری الزامی است.')).not.toBeInTheDocument()
    })
  })

  describe('۸. تست ثبت‌نام موفق و ارسال داده‌های تمیز به سرور', () => {
    it('با پر کردن مقادیر صحیح، داده‌ها تریم شده و به سرور ارسال و کاربر به لاگین هدایت می‌شود', async () => {
      mockRegister.mockResolvedValueOnce({ success: true })
      const {
        firstNameInput,
        lastNameInput,
        usernameInput,
        emailInput,
        passwordInput,
        confirmPasswordInput,
        submitButton,
      } = renderComponent()

      fireEvent.change(firstNameInput, { target: { value: '  مهتاب  ' } })
      fireEvent.change(lastNameInput, { target: { value: '  مروج  ' } })
      fireEvent.change(usernameInput, { target: { value: '  mahtab_m  ' } })
      fireEvent.change(emailInput, { target: { value: '  mahtab@example.com  ' } })
      fireEvent.change(passwordInput, { target: { value: 'Secret1234!' } })
      fireEvent.change(confirmPasswordInput, { target: { value: 'Secret1234!' } })

      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(mockRegister).toHaveBeenCalledWith({
          first_name: 'مهتاب',
          last_name: 'مروج',
          username: 'mahtab_m',
          email: 'mahtab@example.com',
          password: 'Secret1234!',
        })
        expect(mockNavigate).toHaveBeenCalledWith('/login')
      })
    })

    it('در صورت بازگشت خطای اعتبارسنجی از بک‌اند (مثلاً نام‌کاربری تکراری)، زیر فیلد نمایش می‌یابد', async () => {
      mockRegister.mockResolvedValueOnce({
        success: false,
        fieldErrors: { username: ['این نام کاربری قبلاً در سامانه ثبت شده است.'] },
      })
      const {
        usernameInput,
        emailInput,
        passwordInput,
        confirmPasswordInput,
        submitButton,
      } = renderComponent()

      fireEvent.change(usernameInput, { target: { value: 'existing_user' } })
      fireEvent.change(emailInput, { target: { value: 'valid@example.com' } })
      fireEvent.change(passwordInput, { target: { value: 'Secret1234!' } })
      fireEvent.change(confirmPasswordInput, { target: { value: 'Secret1234!' } })

      fireEvent.click(submitButton)

      expect(
        await screen.findByText('این نام کاربری قبلاً در سامانه ثبت شده است.')
      ).toBeInTheDocument()
    })
  })
})
