/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// BASE_PATH is set by the GitHub Pages workflow, e.g. "/TarkovFieldbook/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  // A new value per build: the data URL carries it, so a fresh app never reads a cached older snapshot.
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  plugins: [react()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
})
