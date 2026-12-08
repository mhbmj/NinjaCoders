import '@testing-library/jest-dom'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// پاک‌سازی خودکار DOM بعد از هر تست
afterEach(() => {
  cleanup()
})
