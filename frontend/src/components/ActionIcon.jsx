import { Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function ActionIcon({ action, label, to, ...props }) {
  const remove = action === 'delete'
  const Icon = remove ? Trash2 : Pencil
  const Control = to ? Link : 'button'
  return (
    <Control
      {...(to ? { to } : { type: 'button' })}
      aria-label={label}
      title={label}
      className={'glass-btn-secondary size-11 shrink-0 p-0 ' + (remove
        ? 'text-rose-700 hover:border-rose-300 hover:bg-rose-50 dark:text-rose-300 dark:hover:border-rose-700 dark:hover:bg-rose-950'
        : '')}
      {...props}
    >
      <Icon size={18} aria-hidden="true" />
    </Control>
  )
}
