import GlassSelect from './GlassSelect'
import useLookupOptions from '../hooks/useLookupOptions'

function ResourceGroupField({ name, label, values, setField, errors }) {
  const [options, status] = useLookupOptions('/' + name + '/')
  const error = errors[name]
  return (
    <div className="min-w-0">
      <label htmlFor={name} className="text-sm font-semibold">{label}</label>
      <GlassSelect id={name} multiple className="glass-field mt-2" options={options}
        value={values[name]} onSelect={ids => setField(name, ids)}
        placeholder={'انتخاب ' + label} removeLabel={'حذف از ' + label}
        disabled={status !== 'ready'} aria-invalid={Boolean(error)}
        aria-describedby={error ? name + '-error' : undefined} />
      {['error', 'unavailable'].includes(status) &&
        <p role="status" className="mt-2 text-xs">دریافت فهرست {label} ممکن نشد.</p>}
      {error && <p id={name + '-error'} role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  )
}

export default function ResourceGroups(props) {
  return (
    <div className="mb-5 grid gap-5 sm:grid-cols-2">
      <ResourceGroupField name="tags" label="برچسب‌ها" {...props} />
      <ResourceGroupField name="collections" label="مجموعه‌ها" {...props} />
      {props.values.access_policy === 'inherit' && (
        <p className="text-sm leading-6 sm:col-span-2">
          برای انتشار حداقل یک مجموعه انتخاب کنید. اگر یکی از مجموعه‌ها محرمانه باشد، منبع هم محرمانه است. در غیر این صورت دسترسی ویژهٔ اعضاست.
        </p>
      )}
    </div>
  )
}
