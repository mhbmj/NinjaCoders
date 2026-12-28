import '@testing-library/jest-dom'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// jsdom does not implement the modal dialog lifecycle.
HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
HTMLDialogElement.prototype.close ??= function () { this.open = false }
window.matchMedia ??= media => ({ media, matches: false, addEventListener() {}, removeEventListener() {} })

// پاک‌سازی خودکار DOM بعد از هر تست
afterEach(() => {
  cleanup()
})
