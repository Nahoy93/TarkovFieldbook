/**
 * Runs the end-to-end tests: builds the site and the shell as the tests need them, then runs every
 * *.test.mjs here against the real app. On Linux it needs a display (xvfb-run -a node e2e/run.mjs),
 * tauri-driver (cargo install tauri-driver --locked) and WebKitWebDriver; on Windows tauri-driver
 * and a msedgedriver that matches the WebView2 runtime (TFB_NATIVE_DRIVER names it).
 *
 *   node e2e/run.mjs            build everything, run every test
 *   node e2e/run.mjs keys       … only the test files whose name has "keys" in it
 *   TFB_KEEP=1 node e2e/run.mjs skip the two builds (the last ones are used)
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, REPO } from './site.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const only = process.argv.slice(2);

/**
 * The start page may ask only the site whether it is there (its content security policy names the
 * site). The test site is on this computer, so the test build's policy names this computer instead.
 */
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:*; base-uri 'none'; form-action 'none'";

function sh(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32', ...options });
  if (done.status !== 0) process.exit(done.status ?? 1);
}

if (!process.env.TFB_KEEP) {
  buildSite();
  sh('cargo', ['build', '-p', 'tarkovfieldbook', '--features', 'e2e'], {
    cwd: join(REPO, 'desktop'),
    env: { ...process.env, TAURI_CONFIG: JSON.stringify({ app: { security: { csp: POLICY } } }) },
  });
}

const files = readdirSync(here)
  .filter((f) => f.endsWith('.test.mjs') && (!only.length || only.some((word) => f.includes(word))))
  .map((f) => join(here, f));
sh(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', ...files]);
