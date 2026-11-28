import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forward /api requests to the Express server (server/), so the browser
    // only ever talks to the dev server's own origin: no CORS setup needed.
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})
