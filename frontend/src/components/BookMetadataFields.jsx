import React from 'react'
import { LANGUAGE_OPTIONS } from '../utils/resourceValidation'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'

export default function BookMetadataFields({ values, errors, setField, authors, authorStatus, existing = [] }) {
  const people = new Map([...existing, ...authors].map(person => [
    String(person.id ?? person), person.name || '#' + toPersianDigits(person.id ?? person),
  ]))
  const selected = values.translators
  function props(name) {
    return {
      id: name, name,
      className: 'glass-field mt-2 ' + (errors[name] ? 'glass-field-invalid' : ''),
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? name + '-error' : undefined,
    }
  }
  function error(name) {
    return errors[name] && <p id={name + '-error'} role="alert" className="mt-2 text-xs text-rose-700 dark:text-rose-300">
      {/[آ-ی]/.test(errors[name]) ? errors[name] : 'مقدار این فیلد معتبر نیست.'}
    </p>
  }
  return (
    <div className="grid gap-5 text-sm font-semibold sm:grid-cols-2">
      <div>
        <label htmlFor="page_count">تعداد صفحات</label>
        <input {...props('page_count')} inputMode="numeric" dir="ltr" value={toPersianDigits(values.page_count)}
          onChange={event => setField('page_count', toAsciiDigits(event.target.value))} />
        {error('page_count')}
      </div>
      <div>
        <label htmlFor="original_language">زبان اصلی اثر</label>
        <select {...props('original_language')} value={values.original_language}
          onChange={event => setField('original_language', event.target.value)}>
          <option value="">ترجمه‌نشده یا نامشخص</option>
          {values.original_language && !LANGUAGE_OPTIONS.some(item => item.value === values.original_language) &&
            <option value={values.original_language}>{values.original_language}</option>}
          {LANGUAGE_OPTIONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        {error('original_language')}
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="translators">مترجمان</label>
        <select {...props('translators')} disabled={authorStatus !== 'ready'} value=""
          onChange={event => setField('translators', [...selected, event.target.value])}>
          <option value="" disabled>{authorStatus === 'error' ? 'دریافت فهرست ممکن نشد' : 'افزودن مترجم'}</option>
          {Array.from(people, ([id, name]) => !selected.includes(id) && <option key={id} value={id}>{name}</option>)}
        </select>
        {selected.length > 0 && <div className="mt-2 flex flex-wrap gap-2">
          {selected.map(id => <button key={id} type="button" aria-label={'حذف مترجم ' + people.get(id)}
            className="min-h-10 rounded-xl bg-indigo-50 px-3 text-indigo-800 dark:bg-indigo-950 dark:text-cyan-200"
            onClick={() => setField('translators', selected.filter(item => item !== id))}>
            {people.get(id)} ×
          </button>)}
        </div>}
        {error('translators')}
      </div>
    </div>
  )
}
