import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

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
    rollupOptions: {
      input: {
        // La consola es un módulo aparte: se puede abrir sin cargar el diseñador.
        main: resolve('index.html'),
        console: resolve('console.html'),
      },
    },
  },
})
