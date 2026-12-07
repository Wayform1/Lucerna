import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    watch: {
      ignored: ['**/release/**', '**/android/**', '**/dist/**', '**/.git/**'],
    },
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2500,
  },
})
