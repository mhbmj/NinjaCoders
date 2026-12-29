import GlassSelect from './GlassSelect'
import useLookupOptions from '../hooks/useLookupOptions'
import React from 'react'
import { LANGUAGE_OPTIONS } from '../utils/resourceValidation'
import { toAsciiDigits, toPersianDigits } from '../utils/digits'

export default function BookMetadataFields({ values, errors, setField, existing = [], wide = false }) {
  const [translators, translatorStatus] = useLookupOptions('/authors/?is_translator=true')
  const people = new Map([...existing, ...translators].map(person => [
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
    <div className={'grid gap-5 text-sm font-semibold sm:grid-cols-2' + (wide ? ' lg:grid-cols-3 lg:gap-6' : '')}>
      <div>
        <label htmlFor="page_count">تعداد صفحات</label>
        <input {...props('page_count')} inputMode="numeric" dir="ltr" value={toPersianDigits(values.page_count)}
          onChange={event => setField('page_count', toAsciiDigits(event.target.value))} />
        {error('page_count')}
      </div>
      <div>
        <label htmlFor="original_language">زبان اصلی اثر</label>
        <GlassSelect {...props('original_language')} options={LANGUAGE_OPTIONS} value={values.original_language}
          placeholder="انتخاب زبان اصلی" clearLabel="ترجمه‌نشده یا نامشخص" onSelect={value => setField('original_language', value)} />
        {error('original_language')}
      </div>
      <div className={wide ? 'sm:col-span-2 lg:col-span-1' : 'sm:col-span-2'}>
        <label htmlFor="translators">مترجمان</label>
          <GlassSelect {...props('translators')} multiple disabled={translatorStatus !== 'ready'} value={selected}
          options={Array.from(people, ([id, name]) => ({ id, name }))} removeLabel="حذف مترجم"
          placeholder={translatorStatus === 'error' ? 'دریافت فهرست ممکن نشد' : 'افزودن مترجم'}
          onSelect={value => setField('translators', value)} />
        {error('translators')}
      </div>
    </div>
  )
}
