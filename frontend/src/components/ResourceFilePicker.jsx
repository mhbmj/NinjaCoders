import { useEffect, useRef, useState } from 'react'
import { FileText, ImagePlus, Upload } from 'lucide-react'
import { formatFileSize, MAX_COVER_IMAGE_BYTES, MAX_RESOURCE_FILE_BYTES } from '../utils/resourceValidation'
import ActionIcon from './ActionIcon'
import ResourceCover from './ResourceCover'

export default function ResourceFilePicker({ name, file, error, onSelect, disabled, resource }) {
  const cover = name === 'cover_image'
  const input = useRef(null)
  const preview = useRef(null)
  const [dragging, setDragging] = useState(false)
  const currentCover = cover && !file && resource?.cover_image
  const currentFile = !cover && !file && (resource?.has_file ?? Boolean(resource?.file_type || resource?.file_path))
  const Icon = cover ? ImagePlus : file || currentFile ? FileText : Upload
  const label = cover ? 'تصویر جلد' : resource ? 'فایل اصلی' : 'فایل اصلی منبع'
  const required = !cover && !currentFile && (!resource || resource.status === 'published')
  const previewClass = 'pointer-events-none max-h-44 max-w-full rounded-lg object-contain lg:max-h-48'
  const limit = formatFileSize(cover ? MAX_COVER_IMAGE_BYTES : MAX_RESOURCE_FILE_BYTES)
  const showPreview = cover && file && !error && typeof URL.createObjectURL === 'function'

  useEffect(() => {
    if (!showPreview) return
    const url = URL.createObjectURL(file)
    preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file, showPreview])

  function remove() {
    input.current.value = ''
    onSelect(name, null)
    input.current.focus()
  }

  return (
    <div className="flex min-w-0 flex-col">
      <div className="mb-2 flex items-center justify-between gap-2 text-sm">
        <label htmlFor={name} className="font-semibold">{label}
          {required && <span className="text-indigo-700 dark:text-cyan-300"> *</span>}
        </label>
        {cover && <span className="text-xs text-slate-600 dark:text-slate-300">اختیاری</span>}
      </div>
      <input ref={input} id={name} name={name} type="file" className="sr-only"
        data-testid={cover ? 'cover-input' : 'resource-file-input'}
        accept={cover ? 'image/png,image/jpeg,image/webp' : '.pdf,.epub,application/pdf,application/epub+zip'}
        aria-label={resource ? label : 'انتخاب ' + label} aria-required={required} aria-invalid={Boolean(error)}
        aria-describedby={name + (error ? '-error' : '-hint')}
        onChange={event => {
          const selected = event.target.files?.[0]
          if (selected) onSelect(name, selected)
        }} />
      <div className={`file-focus relative flex flex-1 items-center rounded-2xl border border-dashed transition-colors
        ${cover ? 'min-h-48' : 'min-h-32'}
        ${error ? 'border-rose-500 dark:border-rose-400' : dragging
          ? 'border-indigo-600 bg-stone-100 dark:border-cyan-300 dark:bg-zinc-700'
          : 'border-stone-300 bg-stone-50/70 hover:border-indigo-500 dark:border-zinc-600 dark:bg-black/10 dark:hover:border-cyan-300'}`}
        onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault()
          setDragging(false)
          const selected = event.dataTransfer.files?.[0]
          if (selected && !disabled) {
            input.current.value = ''
            onSelect(name, selected)
          }
        }}>
        <label htmlFor={name} className={`flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-3 self-stretch p-4 text-center
          ${cover ? '' : 'sm:flex-row sm:gap-5 sm:text-right'} ${file ? 'pt-14' : ''} ${!cover && file ? 'sm:pl-16 sm:pt-4' : ''}`}>
          {showPreview ? (
            <img ref={preview} alt="پیش‌نمایش جلد" title={file.name} className={previewClass} />
          ) : currentCover ? (
            <ResourceCover src={currentCover} alt="جلد فعلی" className={previewClass}
              fallback={<span className="text-sm">پیش‌نمایش جلد فعلی در دسترس نیست.</span>} />
          ) : (
            <Icon aria-hidden="true" strokeWidth={1.5} className="pointer-events-none size-8 shrink-0 text-stone-500 dark:text-zinc-300" />
          )}
          <span className="pointer-events-none min-w-0 max-w-full space-y-1 text-sm leading-6">
            {currentFile && <span className="block font-bold">فایل فعلی <bdi>{resource.file_type?.toUpperCase()}</bdi></span>}
            {file && (!showPreview || resource) && <bdi className="block truncate font-bold" title={file.name}>{file.name}</bdi>}
            <span className="block font-bold text-indigo-700 dark:text-cyan-300">
              {cover ? (file || currentCover ? 'تغییر تصویر جلد' : 'انتخاب تصویر جلد') : (file || currentFile ? 'تغییر فایل' : 'انتخاب فایل')}
              {!file && !cover && !currentFile && <span className="hidden font-normal text-slate-700 dark:text-slate-200 sm:inline"> یا فایل را اینجا رها کنید</span>}
            </span>
            <span id={name + '-hint'} className="block text-xs leading-6 text-slate-600 dark:text-slate-300">
              {file ? formatFileSize(file.size) : currentFile && resource.file_size
                ? formatFileSize(resource.file_size)
                : <><bdi dir="ltr">{cover ? 'JPG, PNG, WebP' : 'PDF, EPUB'}</bdi> تا {limit}</>}
            </span>
          </span>
        </label>
        {file && <div className="absolute left-2 top-2">
          <ActionIcon action="delete" label={cover ? 'حذف تصویر جلد' : resource ? 'حذف فایل اصلی' : 'حذف فایل'} onClick={remove} disabled={disabled} />
        </div>}
      </div>
      {error && <p id={name + '-error'} role="alert" className="mt-1.5 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  )
}
