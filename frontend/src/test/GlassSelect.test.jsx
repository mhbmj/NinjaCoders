import React, { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import GlassSelect from '../components/GlassSelect'

const options = [{ id: 1, name: 'کیان' }, { id: 2, name: 'سارا' }]

function Example({ multiple = false, submit }) {
  const [value, setValue] = useState(multiple ? [] : '2')
  return (
    <form onSubmit={submit}>
      <label htmlFor="person">شخص</label>
      <GlassSelect id="person" multiple={multiple} options={options} value={value} onSelect={setValue} />
      <button type="submit">ثبت</button>
    </form>
  )
}

it('filters Persian names with Arabic characters and selects without submitting', async () => {
  const user = userEvent.setup()
  const submit = vi.fn(event => event.preventDefault())
  render(<Example submit={submit} />)
  const input = screen.getByRole('combobox')
  await user.type(input, 'كي')
  expect(screen.getAllByRole('option')).toHaveLength(1)
  await user.keyboard('{Enter}')
  expect(input).toHaveValue('کیان')
  expect(submit).not.toHaveBeenCalled()
  expect(input).toHaveFocus()
  await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
  expect(input).toHaveValue('سارا')
})

it('restores the selection on Escape or focus loss', async () => {
  const user = userEvent.setup()
  render(<Example />)
  const input = screen.getByRole('combobox')
  await user.type(input, 'ناشناس')
  expect(screen.getByText('گزینه‌ای پیدا نشد.')).toBeVisible()
  await user.keyboard('{Escape}')
  expect(input).toHaveValue('سارا')
  await user.click(input)
  await user.tab()
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(input).toHaveValue('سارا')
})

it('keeps multiple choices and allows removing one independently', async () => {
  const user = userEvent.setup()
  render(<Example multiple />)
  await user.click(screen.getByRole('combobox'))
  await user.click(screen.getByRole('option', { name: 'سارا' }))
  await user.click(screen.getByRole('option', { name: 'کیان' }))
  expect(screen.getAllByRole('option', { selected: true })).toHaveLength(2)
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: 'حذف سارا' }))
  expect(screen.queryByText('سارا')).toBeNull()
  expect(screen.getByText('کیان')).toBeVisible()
})
