/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { serviceWorker } from './scripts/pwa/plugin.ts'

/**
 * The content security policy of the built site: scripts, data and fonts only from the site itself,
 * pictures also from the wiki's picture host. A new picture source must be added here. Inline style
 * attributes stay allowed: Leaflet's markers and the map legend set colours in their markup.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://static.wikia.nocookie.net",
  "connect-src 'self'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

/**
 * Puts the policy in the built page only (the dev server's hot reload needs inline scripts), right
 * after the character set and before any script or style it governs.
 */
const csp = (): Plugin => ({
  name: 'tfb-csp',
  apply: 'build',
  transformIndexHtml: (html) => {
    const charset = '<meta charset="UTF-8" />'
    if (!html.includes(charset)) throw new Error('index.html: the CSP goes after <meta charset="UTF-8" />, which is missing')
    return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`)
  },
})

// BASE_PATH is set by the GitHub Pages workflow, e.g. "/TarkovFieldbook/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  // A new value per build: the data URL carries it, so a fresh app never reads a cached older snapshot.
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  plugins: [react(), csp(), serviceWorker()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
})
