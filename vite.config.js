import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE_URL || './',
  // Solo los tests de reglas de Firestore (test/). functions/ ya no la usa
  // la app y sus tests no se ejecutan (ver README).
  test: {
    include: ['test/**/*.test.js'],
  },
})
