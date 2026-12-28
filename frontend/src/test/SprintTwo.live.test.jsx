// Started by manage.py test resources.sprint2_ui with an ephemeral test database.
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'
import App from '../App'
import { toPersianDigits } from '../utils/digits'

const { SPRINT2_URL, SPRINT2_PASSWORD, SPRINT2_BOOK, SPRINT2_MEDIA } = process.env

function openPage(path) {
  cleanup()
  window.history.replaceState({}, '', path)
  render(<App />)
}

const click = async name => {
  const button = await screen.findByRole('button', { name })
  await waitFor(() => expect(button).toBeEnabled())
  fireEvent.click(button)
}

const sessions = new Map()
async function signIn(name) {
  cleanup()
  localStorage.clear()
  if (sessions.has(name)) {
    for (const [key, value] of sessions.get(name)) localStorage.setItem(key, value)
    return
  }
  openPage('/login')
  const enter = (field, value) => fireEvent.change(document.querySelector('[name=' + field + ']'), { target: { value } })
  enter('username', 'seed_' + name)
  enter('password', SPRINT2_PASSWORD)
  await click('ورود به سامانه')
  await waitFor(() => expect(window.location.pathname).toBe('/'))
  expect(JSON.parse(localStorage.getItem('user_info')).username).toBe('seed_' + name)
  sessions.set(name, Object.entries(localStorage))
}

async function choose(label, name) {
  const field = await screen.findByLabelText(label)
  await waitFor(() => expect(field).toBeEnabled())
  fireEvent.click(field)
  fireEvent.click(await screen.findByRole('option', { name }))
  fireEvent.blur(field)
}

async function checkCatalog(query, title, id, visible) {
  openPage('/resources?search=' + query)
  await screen.findByText(visible ? '۱ عنوان' : '۰ عنوان')
  if (visible) await screen.findByText(title)
  else expect(screen.queryByText(title)).toBeNull()
  openPage('/resources/' + id)
  if (visible) await screen.findByRole('heading', { name: toPersianDigits(title) })
  else await screen.findByText('منبع پیدا نشد.')
}

describe.skipIf(!SPRINT2_URL)('Sprint 2 • React with live Django', () => {
  beforeAll(() => {
    expect(window.location.hostname).toBe('127.0.0.1')
    configure({ asyncUtilTimeout: 5000 })
  })

  it('denies the member panel and shows activation, renewal and cancellation', async () => {
    await signIn('member1')
    openPage('/dashboard')
    await screen.findByRole('heading', { name: 'دسترسی به این بخش مجاز نیست' })
    await signIn('admin')
    openPage('/dashboard/subscriptions')
    await click(/seed_member1.*مدیریت/)
    await choose('طرح اشتراک', /Sprint/)
    await click('فعال‌سازی اشتراک')
    await click('تأیید فعال‌سازی')
    await screen.findByText('اشتراک فعال شد.')
    await click('تمدید اشتراک')
    await click('تأیید تمدید')
    await screen.findByText('اشتراک تمدید شد.')
    await signIn('member1')
    openPage('/subscriptions')
    await screen.findByText('فعال')
    await signIn('admin')
    openPage('/dashboard/subscriptions')
    await click(/seed_member1.*مدیریت/)
    await click('لغو اشتراک')
    await click('تأیید لغو')
    await screen.findByText('اشتراک لغو شد.')
    await signIn('member1')
    openPage('/subscriptions')
    await screen.findByText('لغوشده')
  }, 30000)

  it('refreshes researcher results and detail after grant and revocation', async () => {
    const verify = async visible => {
      await signIn('researcher')
      await checkCatalog('confidential', 'Sprint 2 - confidential', SPRINT2_BOOK, visible)
    }
    await verify(false)
    await signIn('admin')
    openPage('/dashboard/permissions')
    for (const [label, name] of [['انتخاب کاربر', /seed_researcher/], ['انتخاب منبع', /confidential/]]) {
      const field = await screen.findByLabelText(label)
      const option = await within(field).findByRole('option', { name })
      fireEvent.change(field, { target: { value: option.value } })
    }
    fireEvent.change(screen.getByLabelText('نوع مجوز'), { target: { value: 'view_metadata' } })
    await click('اعطای مجوز')
    await screen.findByText('مجوز ثبت شد.')
    await verify(true)
    await signIn('admin')
    openPage('/dashboard/permissions')
    await click('لغو مجوز')
    await click('تأیید لغو')
    await screen.findByText('مجوز لغو شد.')
    await screen.findByText(/^لغوشده ·/)
    await verify(false)
  }, 30000)

  it('rejects incomplete publication, saves PDF and cover, publishes, blocks duplicates and archives', async () => {
    const title = 'SprintDemo'
    const search = title + '&language=fa&file_type=pdf'
    const upload = (label, path, type, name = path) => {
      const file = new File([readFileSync(join(SPRINT2_MEDIA, path))], name, { type })
      fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } })
    }
    await signIn('librarian1')
    openPage('/dashboard/resources/new')
    fireEvent.change(await screen.findByLabelText('عنوان'), { target: { value: title } })
    await click('ذخیره پیش‌نویس')
    await click('انتشار منبع')
    const id = window.location.pathname.split('/')[3]
    expect(screen.getByLabelText('فایل اصلی')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('دسته‌بندی')).toHaveAttribute('aria-invalid', 'true')
    await choose('دسته‌بندی', 'ادبیات')
    await choose('زبان', 'فارسی')
    await choose('سیاست دسترسی', /عمومی/)
    upload('فایل اصلی', 'demo.pdf', 'application/pdf')
    upload('تصویر جلد', 'demo.png', 'image/png')
    await click('ذخیره پیش‌نویس')
    await screen.findByRole('heading', { name: title })
    fireEvent.click(screen.getByRole('link', { name: 'ویرایش منبع' }))
    await click('انتشار منبع')
    await screen.findByText('منبع منتشر شد.')
    await signIn('member1')
    await checkCatalog(search, title, id, true)
    await signIn('librarian1')
    openPage('/dashboard/resources/new')
    await screen.findByLabelText('فایل اصلی')
    upload('فایل اصلی', 'demo.pdf', 'application/pdf', 'renamed.pdf')
    await click('ذخیره پیش‌نویس')
    await screen.findByText('این فایل قبلاً ثبت شده است.')
    openPage('/dashboard/resources?search=' + title)
    await click('بایگانی ' + title)
    await click('تأیید بایگانی')
    const row = await screen.findByRole('row', { name: /SprintDemo/ })
    await within(row).findByText('بایگانی‌شده')
    await signIn('member1')
    await checkCatalog(search, title, id, false)
  }, 30000)
})
