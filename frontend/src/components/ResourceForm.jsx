import { BookOpen } from 'lucide-react'
import ResourceFilePicker from './ResourceFilePicker'
import SectionHeading from './ResourceSectionHeading'

export default function ResourceForm({ formRef, title, hint, aside, children, ...props }) {
  return (
    <form ref={formRef} noValidate {...props}
      className="rounded-3xl border text-slate-900 dark:text-slate-100 border-stone-200/90 bg-white px-5 py-7 shadow-[0_8px_32px_-14px_rgba(47,39,28,0.15)] dark:border-white/10 dark:bg-[#232529] dark:shadow-none sm:p-8 lg:p-10 xl:p-12 dark:[&_.glass-field:not(.glass-field-invalid)]:bg-black/10">
      <header className="mb-8 flex flex-col gap-2 border-b border-stone-200 pb-7 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-2xl font-black leading-relaxed text-slate-950 dark:text-white sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-600 dark:text-slate-300">{hint}</p>
        </div>
        {aside}
      </header>
      {children}
    </form>
  )
}

export function ResourceBasics({ files, errors, onSelect, disabled, resource, children }) {
  const picker = name => (
    <ResourceFilePicker name={name} file={files[name]} error={errors[name]}
      onSelect={onSelect} disabled={disabled} resource={resource} />
  )

  return (
    <>
      <SectionHeading icon={BookOpen} title="اطلاعات اصلی" />
      <div className="mb-6 grid items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_32%] lg:gap-10 xl:gap-14">
        <div className="min-w-0 space-y-6">
          {children}
          {picker('file')}
        </div>
        {picker('cover_image')}
      </div>
    </>
  )
}
