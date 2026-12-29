import { useLayoutEffect, useRef } from 'react'

// Wait for the new step or validation messages to be mounted. Typing must
// never move focus to another field just because it still has an error.
export default function useFormFocus() {
  const formRef = useRef(null)
  const pending = useRef(null)

  useLayoutEffect(() => {
    if (!pending.current) return
    const target = formRef.current?.querySelector(pending.current)
    pending.current = null
    target?.focus()
  })

  function focusAfterRender(selector = '[aria-invalid="true"]:not(:disabled)') {
    pending.current = selector
  }

  return [formRef, focusAfterRender]
}
