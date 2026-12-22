/**
 * Runs the end-to-end tests: builds the site and the shell as the tests need them, then runs every
 * *.test.mjs here against the real app. On Linux it needs a display (xvfb-run -a node e2e/run.mjs),
 * tauri-driver (cargo install tauri-driver --locked) and WebKitWebDriver; on Windows tauri-driver
 * and a msedgedriver that matches the WebView2 runtime (TFB_NATIVE_DRIVER names it).
 *
 *   node e2e/run.mjs            build everything, run every test
 *   node e2e/run.mjs keys       … only the test files whose name has "keys" in it
 *   node e2e/run.mjs --build    only the two builds
 *   node e2e/run.mjs --keep     skip the two builds: the last ones are used (TFB_KEEP=1 does the same)
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { builtKey, holdsKey } from '../ci/release.mjs';
import { BINARY } from './app.mjs';
import { buildSite, POLICY, REPO } from './site.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const flags = process.argv.slice(2).filter((word) => word.startsWith('--'));
const only = process.argv.slice(2).filter((word) => !word.startsWith('--'));
for (const flag of flags) {
  if (flag !== '--build' && flag !== '--keep') {
    console.error(`Not known: ${flag}`);
    process.exit(2);
  }
}

/** Runs a program (cargo, node) and ends with its failure when it fails. No shell is in between. */
function sh(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (done.error) console.error(`${command} could not be started: ${done.error.message}`);
  if (done.status !== 0) process.exit(done.status ?? 1);
}

if (!process.env.TFB_KEEP && !flags.includes('--keep')) {
  buildSite();
  // The tests' program is built without the key that updates are signed with, whether the
  // repository has its key or not: a test tells it of a newer version itself (TFB_UPDATE), and the
  // program a test starts must never ask GitHub for one and install it.
  const config = { app: { security: { csp: POLICY } }, plugins: { updater: { pubkey: '' } } };
  sh('cargo', ['build', '-p', 'tarkovfieldbook', '--features', 'e2e'], {
    cwd: join(REPO, 'desktop'),
    env: { ...process.env, TAURI_CONFIG: JSON.stringify(config) },
  });
  if (holdsKey(BINARY, builtKey())) {
    console.error('The program for the tests was built with the update key in it: it is to be built without (see above).');
    process.exit(1);
  }
}

if (flags.includes('--build')) process.exit(0);

const files = readdirSync(here)
  .filter((f) => f.endsWith('.test.mjs') && (!only.length || only.some((word) => f.includes(word))))
  .map((f) => join(here, f));
// On a GitHub run the failures are also told where they can be read without the log.
const reporters = ['--test-reporter=spec', '--test-reporter-destination=stdout'];
if (process.env.GITHUB_ACTIONS) reporters.push(`--test-reporter=${pathToFileURL(join(here, 'annotate.mjs')).href}`, '--test-reporter-destination=stdout');
// Where the tests write down how long the program took to start, for that summary.
const notes = mkdtempSync(join(tmpdir(), 'tfb-run-'));
process.on('exit', () => rmSync(notes, { recursive: true, force: true }));
sh(process.execPath, ['--test', '--test-concurrency=1', ...reporters, ...files], { env: { ...process.env, TFB_STARTS: join(notes, 'starts.txt') } });
