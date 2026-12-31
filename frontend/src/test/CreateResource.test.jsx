import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest'
import {
  MAX_RESOURCE_FILE_BYTES,
  buildResourceFormData,
  formatFileSize,
  getExtension,
  mapServerErrors,
  splitAuthors,
  validateCoverImage,
  validateDocumentFile,
  validateResourceForm,
} from '../utils/resourceValidation'
import CreateResource from '../pages/CreateResource'
import ProtectedRoute from '../components/ProtectedRoute'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import axiosClient from '../api/axiosClient'

const navigateMock = vi.fn()

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../api/axiosClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useNavigate: () => navigateMock,
  }
})

const librarian = {
  user: { id: 1, username: 'librarian_user', role: 'LIBRARIAN' },
  role: 'LIBRARIAN',
  isAuthenticated: true,
  isLibrarian: true,
  isAdmin: false,
  loading: false,
}

const makeFile = (name, type, content, size) => {
  const file = new File([content], name, { type })
  if (size) Object.defineProperty(file, 'size', { value: size })
  return file
}

const renderCreateResource = () =>
  render(
    <MemoryRouter>
      <CreateResource />
    </MemoryRouter>
  )

beforeAll(() => {
  // jsdom پیاده‌سازی createObjectURL ندارد؛ برای پیش‌نمایش جلد شبیه‌سازی می‌کنیم
  global.URL.createObjectURL = vi.fn(() => 'blob:mock-cover')
  global.URL.revokeObjectURL = vi.fn()
})

beforeEach(() => {
  vi.clearAllMocks()
  axiosClient.get.mockImplementation(async path => ({
    data: {
      '/categories/': [{ id: 1, title: 'کتاب' }],
      '/authors/?is_author=true': [{ id: 5, name: 'احمد کسروی' }, { id: 7, name: 'فرد مشترک' }],
      '/authors/?is_translator=true': [{ id: 6, name: 'مترجم نمونه' }, { id: 7, name: 'فرد مشترک' }],
      '/collections/': [{ id: 21, title: 'داستان‌ها' }],
      '/tags/': [{ id: 13, title: 'هنر' }],
      '/publishers/': [{ id: 4, name: 'ناشر نمونه' }],
    }[path],
  }))
  useAuth.mockReturnValue(librarian)
})

/* ============================================================
   منطق خالص اعتبارسنجی فایل (الزامات SR-RES-03 / SR-RES-04)
   ============================================================ */

describe('اعتبارسنجی فایل اصلی منبع', () => {
  it('فایل PDF با MIME صحیح را می‌پذیرد', () => {
    expect(validateDocumentFile(makeFile('book.pdf', 'application/pdf', '%PDF-1.4'))).toBe('')
  })

  it('فایل EPUB را می‌پذیرد', () => {
    expect(validateDocumentFile(makeFile('book.epub', 'application/epub+zip', 'PK'))).toBe('')
  })

  it('نبود فایل را با پیام الزامی بودن رد می‌کند', () => {
    expect(validateDocumentFile(null)).toBe('بارگذاری فایل اصلی منبع الزامی است.')
  })

  it('پسوند غیرمجاز (docx) را رد می‌کند', () => {
    const error = validateDocumentFile(makeFile('book.docx', 'application/msword', 'x'))
    expect(error).toBe('فقط فایل‌های PDF و EPUB قابل بارگذاری هستند.')
  })

  it('MIME ناسازگار با پسوند را رد می‌کند', () => {
    const error = validateDocumentFile(makeFile('book.pdf', 'text/html', '%PDF'))
    expect(error).toContain('هم‌خوانی ندارد')
  })

  it('فایل بزرگ‌تر از ۵۰ مگابایت را رد می‌کند (SR-RES-04)', () => {
    const heavy = makeFile('big.pdf', 'application/pdf', '%PDF', MAX_RESOURCE_FILE_BYTES + 1)
    const error = validateDocumentFile(heavy)
    expect(error).toContain('۵۰ مگابایت')
  })

  it('فایل خالی را رد می‌کند', () => {
    const empty = makeFile('empty.pdf', 'application/pdf', '', 0)
    expect(validateDocumentFile(empty)).toBe('فایل انتخاب‌شده خالی است.')
  })
})

describe('اعتبارسنجی تصویر جلد', () => {
  it('نبود جلد مجاز است (اختیاری بودن طبق SR-RES-01)', () => {
    expect(validateCoverImage(null)).toBe('')
  })

  it('تصویر PNG را می‌پذیرد', () => {
    expect(validateCoverImage(makeFile('cover.png', 'image/png', 'x'))).toBe('')
  })

  it('فرمت GIF را رد می‌کند', () => {
    const error = validateCoverImage(makeFile('cover.gif', 'image/gif', 'x'))
    expect(error).toContain('JPG، PNG یا WebP')
  })

  it('تصویر بزرگ‌تر از ۵ مگابایت را رد می‌کند', () => {
    const heavy = makeFile('cover.png', 'image/png', 'x', 6 * 1024 * 1024)
    expect(validateCoverImage(heavy)).toContain('۵ مگابایت')
  })
})

/* ============================================================
   اعتبارسنجی فیلدهای فرم
   ============================================================ */

describe('اعتبارسنجی فیلدهای الزامی فرم', () => {
  const baseValues = {
    title: 'تاریخ مشروطه ایران',
    authors: 'احمد کسروی',
    language: 'fa',
    category: 'book',
    access_policy: 'members',
  }
  const validFile = { file: makeFile('book.pdf', 'application/pdf', '%PDF-1.4') }

  it('فرم کامل و معتبر هیچ خطایی ندارد', () => {
    expect(validateResourceForm(baseValues, validFile)).toEqual({})
  })

  it('نبود عنوان، دسته‌بندی و فایل را گزارش می‌کند', () => {
    const errors = validateResourceForm(
      { ...baseValues, title: '  ', category: '', authors: '' },
      {}
    )
    expect(errors.title).toBe('عنوان منبع الزامی است.')
    expect(errors.category).toBe('انتخاب دسته‌بندی الزامی است.')
    expect(errors.authors).toBeUndefined()
    expect(errors.file).toBe('بارگذاری فایل اصلی منبع الزامی است.')
  })

  it('برای سال انتشار نوع تقویم می‌خواهد', () => {
    const values = { ...baseValues, publication_year: '1402' }
    expect(validateResourceForm({ ...values, calendar_type: '' }, validFile).calendar_type).toBeTruthy()
    expect(validateResourceForm({ ...values, calendar_type: 'jalali' }, validFile).calendar_type).toBeUndefined()
  })

  it('سال انتشار غیرعددی را رد می‌کند', () => {
    const errors = validateResourceForm({ ...baseValues, publication_year: 'سال' }, validFile)
    expect(errors.publication_year).toBe('سال انتشار باید عدد باشد.')
  })

  it('سال انتشار خارج از بازه معقول را رد می‌کند', () => {
    const errors = validateResourceForm({ ...baseValues, publication_year: '12' }, validFile)
    expect(errors.publication_year).toContain('چهاررقمی')
  })

  it('شابک نامعتبر را رد و شابک ۱۳ رقمی را می‌پذیرد', () => {
    expect(
      validateResourceForm({ ...baseValues, isbn: '123' }, validFile).isbn
    ).toContain('۱۰ یا ۱۳ رقم')
    expect(
      validateResourceForm({ ...baseValues, isbn: '978-964-00-0000-0' }, validFile).isbn
    ).toBeUndefined()
  })

  it('نبود شابک و جلد را مجاز می‌داند (UR-RES-03)', () => {
    const errors = validateResourceForm({ ...baseValues, isbn: '' }, validFile)
    expect(errors.isbn).toBeUndefined()
    expect(errors.cover_image).toBeUndefined()
  })
})

/* ============================================================
   کمکی‌ها و ساخت بدنه درخواست
   ============================================================ */

describe('توابع کمکی', () => {
  it('پسوند فایل را با حروف کوچک برمی‌گرداند', () => {
    expect(getExtension('Book.PDF')).toBe('.pdf')
    expect(getExtension('noext')).toBe('')
  })

  it('حجم فایل را خوانا قالب‌بندی می‌کند', () => {
    expect(formatFileSize(0)).toBe('۰ کیلوبایت')
    expect(formatFileSize(2048)).toBe('۲ کیلوبایت')
    expect(formatFileSize(5 * 1024 * 1024)).toBe('۵ مگابایت')
  })

  it('نویسندگان را بر اساس کاما فارسی و لاتین جدا می‌کند', () => {
    expect(splitAuthors('احمد کسروی، محمدعلی فروغی,  عبدالحسین ')).toEqual([
      'احمد کسروی',
      'محمدعلی فروغی',
      'عبدالحسین',
    ])
    expect(splitAuthors('')).toEqual([])
  })
})

async function choose(label, name) {
  const field = screen.getByLabelText(label)
  await waitFor(() => expect(field).toBeEnabled())
  fireEvent.click(field)
  fireEvent.click(screen.getByRole('option', { name }))
  fireEvent.blur(field)
}

describe('ساخت FormData برای ارسال multipart', () => {
  it('sends translators separately from authors and includes optional metadata', () => {
    const data = buildResourceFormData({ authors: ['1'], translators: ['2', '3'], page_count: '250', original_language: 'en' })
    expect(data.getAll('translators')).toEqual(['2', '3'])
    expect(data.getAll('authors')).toEqual(['1'])
    expect(data.get('page_count')).toBe('250')
    expect(data.get('original_language')).toBe('en')
  })

  it('فیلدها را با کلیدهای API و نویسندگان تکراری می‌سازد', () => {
    const formData = buildResourceFormData(
      {
        title: 'تاریخ مشروطه',
        authors: 'احمد کسروی، محمدعلی فروغی',
        publisher: 'امیرکبیر',
        publication_year: '1385',
        calendar_type: 'jalali',
        language: 'fa',
        category: 'book',
        access_policy: 'members',
        status: 'published',
        isbn: '',
        description: '',
      },
      { file: makeFile('book.pdf', 'application/pdf', '%PDF'), coverImage: null }
    )

    expect(formData.get('title')).toBe('تاریخ مشروطه')
    expect(formData.getAll('authors')).toEqual(['احمد کسروی', 'محمدعلی فروغی'])
    expect(formData.get('language')).toBe('fa')
    expect(formData.get('category')).toBe('book')
    expect(formData.get('file_path')).toBeInstanceOf(File)
    // فیلدهای خالی نباید ارسال شوند تا اعتبارسنجی سمت سرور ناکام نشود
    expect(formData.has('isbn')).toBe(false)
    expect(formData.has('description')).toBe(false)
    expect(formData.has('cover_image')).toBe(false)
  })
})

describe('نگاشت خطاهای سرور', () => {
  it('خطای فیلد را جدا و خطای کلی را در non_field_errors می‌گذارد', () => {
    const { fieldErrors, formError } = mapServerErrors({
      title: ['منبعی با این عنوان قبلاً ثبت شده است.'],
      non_field_errors: ['فایل ارسالی تکراری است (هش یکسان).'],
    })
    expect(fieldErrors.title).toBe('منبعی با این عنوان قبلاً ثبت شده است.')
    expect(formError).toBe('فایل ارسالی تکراری است (هش یکسان).')
  })

  it('پاسخ درهم‌ریخته را بدون خطا مدیریت می‌کند', () => {
    expect(mapServerErrors(null)).toEqual({ fieldErrors: {}, formError: '' })
    expect(mapServerErrors('خطای رشته‌ای').formError).toBe('خطای رشته‌ای')
  })
})

/* ============================================================
   رفتار کامپوننت
   ============================================================ */

describe('صفحه ثبت منبع (CreateResource)', () => {
  it('عنوان صفحه و فیلدهای اصلی را رندر می‌کند', () => {
    renderCreateResource()
    for (const name of ['اطلاعات اصلی', 'پدیدآورندگان و مشخصات نشر', 'دسترسی و انتشار']) {
      expect(screen.getByRole('heading', { name })).toBeVisible()
    }
    expect(screen.getByRole('heading', { name: 'ثبت منبع دیجیتال جدید' })).toBeInTheDocument()
    expect(screen.getByLabelText(/عنوان منبع/)).toBeInTheDocument()
    expect(screen.getByLabelText(/نویسنده/)).toBeInTheDocument()
    expect(screen.getByLabelText(/دسته‌بندی/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ثبت منبع/ })).toBeInTheDocument()
  })

  it('ارسال فرم خالی خطاهای الزامی را نشان می‌دهد و درخواستی نمی‌فرستد', async () => {
    renderCreateResource()
    fireEvent.click(screen.getByRole('button', { name: /ثبت منبع/ }))

    expect(await screen.findByText('عنوان منبع الزامی است.')).toBeInTheDocument()
    const title = screen.getByLabelText(/عنوان منبع/)
    expect(title).toHaveFocus()
    expect(title).toHaveAccessibleDescription('عنوان منبع الزامی است.')
    expect(screen.getByLabelText('انتخاب فایل اصلی منبع')).toHaveAccessibleDescription('بارگذاری فایل اصلی منبع الزامی است.')
    fireEvent.change(title, { target: { value: 'ریاضی' } })
    expect(title).not.toHaveAttribute('aria-describedby')
    expect(title).toHaveFocus()
    expect(screen.queryByText('نام حداقل یک نویسنده الزامی است.')).toBeNull()
    expect(screen.getByText('انتخاب دسته‌بندی الزامی است.')).toBeInTheDocument()
    expect(screen.getByText('بارگذاری فایل اصلی منبع الزامی است.')).toBeInTheDocument()
    expect(axiosClient.post).not.toHaveBeenCalled()
  })

  it('انتخاب فایل با پسوند غیرمجاز همان لحظه خطا را نشان می‌دهد', async () => {
    renderCreateResource()
    const badFile = makeFile('book.docx', 'application/msword', 'x')
    fireEvent.change(screen.getByLabelText('انتخاب فایل اصلی منبع'), {
      target: { files: [badFile] },
    })

    expect(
      await screen.findByText('فقط فایل‌های PDF و EPUB قابل بارگذاری هستند.')
    ).toBeInTheDocument()
  })

  it('keeps entered data on cancel and clears it only after confirmation', async () => {
    renderCreateResource()
    const title = screen.getByLabelText(/عنوان منبع/)
    fireEvent.change(title, { target: { value: 'کتاب جدید' } })
    fireEvent.change(screen.getByTestId('resource-file-input'), {
      target: { files: [makeFile('book.pdf', 'application/pdf', '%PDF-1.4')] },
    })
    const reset = screen.getByRole('button', { name: 'پاک‌کردن فرم' })
    fireEvent.click(reset)
    expect(await screen.findByRole('dialog', { name: 'پاک‌کردن فرم' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'انصراف' }))
    expect(title).toHaveValue('کتاب جدید')
    expect(screen.getByText('book.pdf')).toBeVisible()
    fireEvent.click(reset)
    fireEvent.click(screen.getByRole('button', { name: 'تأیید پاک‌کردن' }))
    expect(title).toHaveValue('')
    expect(screen.queryByText('book.pdf')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(axiosClient.post).not.toHaveBeenCalled()
  })

  it('replaces a dropped file and restores keyboard focus after removal', () => {
    renderCreateResource()
    const input = screen.getByLabelText('انتخاب فایل اصلی منبع')
    const drop = (target, file) => fireEvent.drop(target, { dataTransfer: { files: [file] } })
    drop(screen.getByText('انتخاب فایل'), makeFile('first.pdf', 'application/pdf', '%PDF-1.4'))
    expect(screen.getByText('first.pdf')).toBeVisible()
    drop(screen.getByText('تغییر فایل'), makeFile('second.epub', 'application/epub+zip', 'epub'))
    expect(screen.queryByText('first.pdf')).toBeNull()
    expect(screen.getByText('second.epub')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'حذف فایل' }))
    expect(input).toHaveFocus()
    expect(screen.queryByText('second.epub')).toBeNull()
    expect(axiosClient.post).not.toHaveBeenCalled()
  })

  it('shows a cover error immediately and clears it on a valid replacement', () => {
    renderCreateResource()
    const input = screen.getByLabelText('انتخاب تصویر جلد')
    fireEvent.change(input, { target: { files: [makeFile('cover.gif', 'image/gif', 'gif')] } })
    expect(input).toHaveAccessibleDescription(/JPG/)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByAltText('پیش‌نمایش جلد')).toBeNull()
    fireEvent.change(input, { target: { files: [makeFile('cover.png', 'image/png', 'png')] } })
    expect(input).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByAltText('پیش‌نمایش جلد')).toBeVisible()
  })

  it('پیش‌نمایش جلد را پس از انتخاب تصویر نشان می‌دهد', async () => {
    renderCreateResource()
    fireEvent.change(screen.getByLabelText('انتخاب تصویر جلد'), {
      target: { files: [makeFile('cover.png', 'image/png', 'x')] },
    })

    const preview = await screen.findByAltText('پیش‌نمایش جلد')
    expect(preview).toHaveAttribute('src', 'blob:mock-cover')
    const remove = screen.getByRole('button', { name: 'حذف تصویر جلد' })
    expect(remove.textContent).toBe('')
    fireEvent.click(remove)
    expect(screen.queryByAltText('پیش‌نمایش جلد')).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-cover')
    expect(axiosClient.post).not.toHaveBeenCalled()
  })

  it.each([
    [/نویسنده/, 'احمد کسروی', 'مترجم نمونه'],
    ['مترجمان', 'مترجم نمونه', 'احمد کسروی'],
  ])('shows only matching and dual-role people for %s', async (label, included, excluded) => {
    renderCreateResource()
    const field = screen.getByLabelText(label)
    await waitFor(() => expect(field).toBeEnabled())
    fireEvent.click(field)
    expect(screen.getByRole('option', { name: included })).toBeVisible()
    expect(screen.getByRole('option', { name: 'فرد مشترک' })).toBeVisible()
    expect(screen.queryByRole('option', { name: excluded })).toBeNull()
  })

  it('فرم معتبر را به‌صورت multipart ارسال و به کاتالوگ هدایت می‌کند', async () => {
    axiosClient.post.mockResolvedValueOnce({ data: { id: 7 } })
    renderCreateResource()

    fireEvent.change(screen.getByLabelText(/عنوان منبع/), {
      target: { name: 'title', value: 'تاریخ مشروطه ایران' },
    })
    await choose(/نویسنده/, 'احمد کسروی')
    fireEvent.change(screen.getByLabelText('تعداد صفحات'), { target: { value: '۳۰۰' } })
    await choose('زبان اصلی اثر', 'انگلیسی')
    await choose('مترجمان', 'مترجم نمونه')
    await choose('مجموعه‌ها', 'داستان‌ها')
    await choose('برچسب‌ها', 'هنر')
    await choose('ناشر', 'ناشر نمونه')
    await choose(/دسته‌بندی/, 'کتاب')
    fireEvent.change(screen.getByLabelText('انتخاب فایل اصلی منبع'), {
      target: { files: [makeFile('book.pdf', 'application/pdf', '%PDF-1.4 test')] },
    })

    fireEvent.click(screen.getByRole('button', { name: /ثبت منبع/ }))

    await waitFor(() => expect(axiosClient.post).toHaveBeenCalled())

    const [url, body] = axiosClient.post.mock.calls[0]
    expect(url).toBe('/resources/')
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('title')).toBe('تاریخ مشروطه ایران')
    expect(body.getAll('authors')).toEqual(['5'])
    expect(body.getAll('translators')).toEqual(['6'])
    expect(body.getAll('tags')).toEqual(['13'])
    expect(body.getAll('collections')).toEqual(['21'])
    expect(body.get('page_count')).toBe('300')
    expect(body.get('original_language')).toBe('en')
    expect(body.get('publisher')).toBe('4')
    expect(body.get('category')).toBe('1')
    expect(body.get('file_path')).toBeInstanceOf(File)
    expect(body.get('file_type')).toBe('pdf')

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/resources', { replace: true }))
  })

  it('preserves the form on cancel and confirms only the requested similar book', async () => {
    const warning = { response: { status: 409, data: { code: 'similar_resource', matches: ['title', 'isbn'] } } }
    axiosClient.post.mockRejectedValueOnce(warning).mockRejectedValueOnce(warning)
      .mockResolvedValueOnce({ data: { id: 21, status: 'draft' } })
    renderCreateResource()
    const title = screen.getByLabelText(/عنوان منبع/)
    fireEvent.change(title, { target: { value: 'اثر مشترک' } })
    await choose(/دسته‌بندی/, 'کتاب')
    await choose('وضعیت انتشار', 'ذخیره به‌عنوان پیش‌نویس')
    const file = makeFile('book.pdf', 'application/pdf', '%PDF-1.4 test')
    fireEvent.change(screen.getByLabelText('انتخاب فایل اصلی منبع'), { target: { files: [file] } })
    const save = screen.getByRole('button', { name: 'ذخیره پیش‌نویس' })
    fireEvent.click(save)
    expect(await screen.findByRole('dialog')).toHaveTextContent('عنوان و شابک')
    fireEvent.click(screen.getByRole('button', { name: 'انصراف' }))
    expect(title).toHaveValue('اثر مشترک')
    expect(axiosClient.post).toHaveBeenCalledTimes(1)
    fireEvent.click(save)
    fireEvent.click(await screen.findByRole('button', { name: 'تأیید و ذخیره' }))
    await waitFor(() => expect(navigateMock).toHaveBeenCalled())
    const body = axiosClient.post.mock.calls[2][1]
    expect(body.get('file_path')).toBe(file)
    expect(body.get('confirm_similar')).toBe('true')
    expect(axiosClient.post.mock.calls[0][1].has('confirm_similar')).toBe(false)
  })

  it('shows the duplicate file error on the selected file and keeps the form', async () => {
    axiosClient.post.mockRejectedValueOnce({ response: { status: 400, data: {
      code: 'validation_error', detail: 'ورودی نامعتبر است.',
      errors: { file_path: ['This file has already been uploaded.'] },
    } } })
    renderCreateResource()
    const title = screen.getByLabelText(/عنوان منبع/)
    fireEvent.change(title, { target: { value: 'کتاب جدید' } })
    await choose(/دسته‌بندی/, 'کتاب')
    const input = screen.getByLabelText('انتخاب فایل اصلی منبع')
    const file = makeFile('book.pdf', 'application/pdf', '%PDF-1.4 test')
    fireEvent.change(input, { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: /ثبت منبع/ }))
    expect(await screen.findByText('این فایل قبلاً ثبت شده است.')).toBeVisible()
    expect(title).toHaveValue('کتاب جدید')
    expect(input.files[0]).toBe(file)
  })

  it('opens the saved draft without announcing publication', async () => {
    axiosClient.post.mockResolvedValueOnce({ data: { id: 8, status: 'draft' } })
    renderCreateResource()
    fireEvent.change(screen.getByLabelText(/عنوان منبع/), { target: { value: 'کتاب جدید' } })
    await choose(/دسته‌بندی/, 'کتاب')
    await choose('وضعیت انتشار', 'ذخیره به‌عنوان پیش‌نویس')
    fireEvent.change(screen.getByLabelText('انتخاب فایل اصلی منبع'), {
      target: { files: [makeFile('book.pdf', 'application/pdf', '%PDF-1.4 test')] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }))
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/dashboard/resources/8/edit', expect.anything()))
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('پیش‌نویس'))
  })

  it('خطای فیلد از سرور را زیر همان ورودی نمایش می‌دهد', async () => {
    axiosClient.post.mockRejectedValueOnce({
      response: { status: 400, data: { title: ['منبعی با این عنوان وجود دارد.'] } },
    })
    renderCreateResource()

    fireEvent.change(screen.getByLabelText(/عنوان منبع/), {
      target: { name: 'title', value: 'تکرار' },
    })
    await choose(/دسته‌بندی/, 'کتاب')
    fireEvent.change(screen.getByLabelText('انتخاب فایل اصلی منبع'), {
      target: { files: [makeFile('book.pdf', 'application/pdf', '%PDF-1.4')] },
    })

    fireEvent.click(screen.getByRole('button', { name: /ثبت منبع/ }))

    expect(await screen.findByText('منبعی با این عنوان وجود دارد.')).toBeInTheDocument()
    expect(screen.getByLabelText(/عنوان منبع/)).toHaveFocus()
    const body = axiosClient.post.mock.calls[0][1]
    expect(body.has('authors')).toBe(false)
    expect(body.has('publisher')).toBe(false)
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('پیام فایل تکراری (SR-RES-07) را به‌صورت خطای کلی نشان می‌دهد', async () => {
    axiosClient.post.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { non_field_errors: ['فایلی با همین هش قبلاً ثبت شده است.'] },
      },
    })
    renderCreateResource()

    fireEvent.change(screen.getByLabelText(/عنوان منبع/), {
      target: { name: 'title', value: 'منبع تکراری' },
    })
    await choose(/دسته‌بندی/, 'کتاب')
    fireEvent.change(screen.getByLabelText('انتخاب فایل اصلی منبع'), {
      target: { files: [makeFile('book.pdf', 'application/pdf', '%PDF-1.4')] },
    })

    fireEvent.click(screen.getByRole('button', { name: /ثبت منبع/ }))

    expect(await screen.findByText('فایلی با همین هش قبلاً ثبت شده است.')).toBeInTheDocument()
  })
})

/* ============================================================
   محافظت نقش مسیر /create-resource
   ============================================================ */

describe('ProtectedRoute برای مسیر ثبت منبع', () => {
  const renderGuarded = () =>
    render(
      <MemoryRouter initialEntries={['/create-resource']}>
        <Routes>
          <Route path="/login" element={<div>صفحه ورود</div>} />
          <Route path="/resources" element={<div>کاتالوگ</div>} />
          <Route
            path="/create-resource"
            element={
              <ProtectedRoute allowedRoles={['LIBRARIAN', 'ADMIN']}>
                <CreateResource />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    )

  it('کتابدار به فرم دسترسی دارد', () => {
    renderGuarded()
    expect(screen.getByRole('heading', { name: 'ثبت منبع دیجیتال جدید' })).toBeInTheDocument()
  })

  it('مدیر کل نیز دسترسی دارد', () => {
    useAuth.mockReturnValue({ ...librarian, role: 'ADMIN', isAdmin: true })
    renderGuarded()
    expect(screen.getByRole('heading', { name: 'ثبت منبع دیجیتال جدید' })).toBeInTheDocument()
  })

  it('کاربر مهمان به صفحه ورود هدایت می‌شود', () => {
    useAuth.mockReturnValue({
      user: null,
      role: 'GUEST',
      isAuthenticated: false,
      isLibrarian: false,
      isAdmin: false,
      loading: false,
    })
    renderGuarded()
    expect(screen.getByText('صفحه ورود')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'ثبت منبع دیجیتال جدید' })).not.toBeInTheDocument()
  })

  it('عضو عادی صفحه «دسترسی غیرمجاز» را می‌بیند', () => {
    useAuth.mockReturnValue({
      user: { username: 'member' },
      role: 'MEMBER',
      isAuthenticated: true,
      isLibrarian: false,
      isAdmin: false,
      loading: false,
    })
    renderGuarded()
    expect(screen.getByText('دسترسی به این بخش مجاز نیست')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'ثبت منبع دیجیتال جدید' })).not.toBeInTheDocument()
  })
})
