import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const api = new URL(env.VITE_API_URL || '/api', 'http://localhost:8000')
  const basePath = api.pathname.replace(/\/$/, '')
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/media/resource_covers/': { target: api.origin, changeOrigin: true },
        '/api/': {
          target: api.origin,
          changeOrigin: true,
          rewrite: path => basePath + path.slice(4),
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
    },
  }
})
