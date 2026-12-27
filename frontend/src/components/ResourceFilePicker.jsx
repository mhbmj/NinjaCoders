import { useEffect, useRef, useState } from 'react'
import { FileUp, ImagePlus } from 'lucide-react'
import ActionIcon from './ActionIcon'
import { formatFileSize } from '../utils/resourceValidation'

export default function ResourceFilePicker({ name, file, error, onSelect }) {
  const input = useRef(null)
  const preview = useRef(null)
  const [dragging, setDragging] = useState(false)
  const cover = name === 'cover_image'
  const Icon = cover ? ImagePlus : FileUp
  const label = cover ? 'تصویر جلد' : 'فایل اصلی'
  const id = 'resource-' + name

  useEffect(() => {
    if (!preview.current) return
    const url = URL.createObjectURL(file)
    preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [cover, file, error])

  function remove() {
    input.current.value = ''
    onSelect(null)
    input.current.focus()
  }

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <div className={`glass-dropzone mt-2 flex min-h-40 items-center gap-2 p-3 text-center
        focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-offset-2
        hover:border-blue-400 hover:bg-blue-50/60 dark:hover:border-cyan-400 dark:hover:bg-cyan-500/10
        ${dragging ? 'glass-dropzone-active' : ''} ${error ? 'border-rose-500 dark:border-rose-400' : ''}`}>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
          {cover && file && !error && URL.createObjectURL ? (
            <img ref={preview} alt="پیش‌نمایش جلد" className="h-16 max-w-full rounded-md object-contain shadow-sm" />
          ) : (
            <span className="rounded-2xl bg-blue-50 p-3 text-blue-700 dark:bg-cyan-400/10 dark:text-cyan-300">
              <Icon size={23} aria-hidden="true" />
            </span>
          )}
          <div className="w-full text-sm font-bold" aria-live="polite">
            {file ? <bdi className="block truncate" title={file.name}>{file.name}</bdi> : 'انتخاب ' + label}
          </div>
          <span id={id + '-hint'} className="text-xs leading-5 text-slate-600 dark:text-slate-300">
            {file ? <>{formatFileSize(file.size)} · تغییر {label}</> : cover
              ? <><bdi dir="ltr">JPG, PNG, WebP</bdi> تا ۵ مگابایت</>
              : <><bdi dir="ltr">PDF, EPUB</bdi> تا ۵۰ مگابایت</>}
          </span>
        </div>
        <input ref={input} id={id} name={name} type="file"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          accept={cover ? '.jpg,.jpeg,.png,.webp' : '.pdf,.epub'}
          aria-invalid={Boolean(error)} aria-describedby={error ? id + '-error' : id + '-hint'}
          onDragOver={() => setDragging(true)} onDragLeave={() => setDragging(false)}
          onDrop={() => setDragging(false)}
          onChange={event => onSelect(event.target.files[0] ?? null)} />
        {file && <div className="relative">
          <ActionIcon action="delete" label={'حذف ' + label} onClick={remove} />
        </div>}
      </div>
      {error && <p id={id + '-error'} role="alert" className="mt-1 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  )
}
