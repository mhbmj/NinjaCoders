const react = require('@vitejs/plugin-react')
const { defineConfig } = require('vite')

// https://vite.dev/config/
module.exports = defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    // Only Django's opt-in integration run needs a live, same-origin API.
    ...(process.env.SPRINT2_URL && {
      environmentOptions: { jsdom: { url: process.env.SPRINT2_URL } },
    }),
    setupFiles: './src/test/setup.js',
  },
})
