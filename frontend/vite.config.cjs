const react = require('@vitejs/plugin-react')
const { defineConfig } = require('vite')
const liveUrl = process.env.REPORTS_TEST_URL || process.env.SPRINT2_URL

// https://vite.dev/config/
module.exports = defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    // Only Django's opt-in integration run needs a live, same-origin API.
    ...(liveUrl && {
      environmentOptions: { jsdom: { url: liveUrl } },
    }),
    setupFiles: './src/test/setup.js',
  },
})
