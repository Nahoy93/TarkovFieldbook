/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { addon } from './scripts/addon/plugin.ts'
import { serviceWorker } from './scripts/pwa/plugin.ts'

/** The origin of the sync server (VITE_SYNC_URL), or '' when the build has none. */
export function syncOrigin(url: string | undefined): string {
  const text = url?.trim()
  if (!text) return ''
  const parsed = new URL(text)
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') throw new Error(`VITE_SYNC_URL must be https: ${text}`)
  return parsed.origin
}

/**
 * The content security policy of the built site: scripts, data and fonts only from the site itself,
 * pictures also from the wiki's picture host, and requests also to the sync server when the build
 * has one, with its WebSockets for the chat (named both ways: older browsers check the wss: address).
 * A new picture source must be added here. Inline style attributes stay allowed: Leaflet's markers
 * and the map legend set colours in their markup.
 *
 * The policy must not name the Windows app's own addresses (ipc: and http://ipc.localhost). The
 * app's shell (desktop/) lets only this site's pages call it, and it knows the page's whole address
 * only when the call comes as a message; a call sent to those addresses tells it the origin alone,
 * which is not enough to tell this site from another on the same host, so the shell refuses it.
 * Blocked here, the call is sent as a message instead (scripts/policy.test.ts).
 */
export const contentPolicy = (sync = '') =>
  [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://static.wikia.nocookie.net",
    `connect-src 'self'${sync ? ` ${sync} ${sync.replace(/^http/, 'ws')}` : ''}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')

/**
 * Puts the policy in the built page only (the dev server's hot reload needs inline scripts), right
 * after the character set and before any script or style it governs.
 */
const csp = (policy: string): Plugin => ({
  name: 'tfb-csp',
  apply: 'build',
  transformIndexHtml: (html) => {
    const charset = '<meta charset="UTF-8" />'
    if (!html.includes(charset)) throw new Error('index.html: the CSP goes after <meta charset="UTF-8" />, which is missing')
    return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
  },
})

// A new value per build: the data URL carries it, so a fresh app never reads a cached older snapshot,
// and the built site's version.json names it, so an app left open sees that a newer build is out.
const BUILD_ID = Date.now().toString(36)

// BASE_PATH is set by the GitHub Pages workflow, e.g. "/TarkovFieldbook/". VITE_SYNC_URL, the sync
// server's address, comes from the environment or a .env file; without it the site offers no sync.
export default defineConfig(({ mode }) => ({
  base: process.env.BASE_PATH ?? '/',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [react(), csp(contentPolicy(syncOrigin(loadEnv(mode, process.cwd(), 'VITE_').VITE_SYNC_URL))), serviceWorker(BUILD_ID), addon()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'sync/**/*.test.ts'],
    // The sync server's runtime module, for its tests in Node.
    alias: { 'cloudflare:workers': new URL('./sync/cloudflare-stub.ts', import.meta.url).pathname },
    environment: 'node',
  },
}))
