/**
 * The real thing, on Windows: an installed older version of the program updates itself to a newer
 * one, from an installer signed as a release's is, and refuses an installer that was tampered
 * with. The workflow runs it (.github/workflows/desktop.yml); it needs nothing but what the other
 * end-to-end tests need, and takes a few minutes.
 *
 *   node e2e/installer.mjs
 *
 * It builds two installers with a key made for this run alone:
 * - the older version, in the tests' flavour (cargo feature `e2e`), so that it can be told to ask
 *   this computer instead of GitHub; it is installed as a player installs it;
 * - the newer version, built without that feature as a release is, and signed by the same steps
 *   that sign a release (ci/release.mjs).
 * Then installer/update.test.mjs starts the installed program and watches what it does. Whatever
 * the outcome, the program is uninstalled again at the end.
 *
 * The newer version is a program as players get it, so once it is installed and starts, it shows
 * the real site for the moment until the test ends it.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check } from '../ci/minisign.mjs';
import { holdsKey, sign, tauri, version } from '../ci/release.mjs';
import { error as sayError } from '../ci/say.mjs';
import { buildSite, POLICY, REPO } from './site.mjs';

if (process.platform !== 'win32') {
  console.log('The installer is for Windows: nothing to test on this system.');
  process.exit(0);
}

const here = fileURLToPath(new URL('.', import.meta.url));
const desktop = join(REPO, 'desktop');
const work = mkdtempSync(join(tmpdir(), 'tfb-installer-'));
/** The version in the repository: the newer one. */
const NEWER = version();
/** A version below every release. */
const OLDER = '0.0.1';
const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TarkovFieldbook';

function run(command, args, options = {}) {
  console.log(`> ${[command, ...args].join(' ')}`);
  const done = spawnSync(command, args, { stdio: 'inherit', cwd: desktop, ...options });
  if (done.error) throw done.error;
  if (done.status !== 0) throw new Error(`${command} ended with ${done.status}`);
}

/** The program as the two builds below leave it, before it is packed into an installer. */
const BUILT = join(desktop, 'target', 'debug', 'tarkovfieldbook.exe');

/** The installer built of a version. */
function setup(version) {
  const folder = join(desktop, 'target', 'debug', 'bundle', 'nsis');
  const name = readdirSync(folder).find((file) => file.includes(`_${version}_`) && file.endsWith('-setup.exe'));
  if (!name) throw new Error(`No installer of version ${version} in ${folder}: ${readdirSync(folder).join(', ')}`);
  return join(folder, name);
}

/** A value of the program's entry in Windows' list of installed programs, or null. */
function installed(value) {
  const asked = spawnSync('reg', ['query', UNINSTALL_KEY, '/v', value], { encoding: 'utf8' });
  return asked.status === 0 ? (new RegExp(`${value}\\s+REG_SZ\\s+(.+)`).exec(asked.stdout)?.[1].trim() ?? null) : null;
}

function uninstall() {
  spawnSync('taskkill', ['/F', '/IM', 'tarkovfieldbook.exe'], { stdio: 'ignore' });
  const uninstaller = installed('UninstallString')?.replaceAll('"', '');
  if (uninstaller && existsSync(uninstaller)) {
    console.log(`> ${uninstaller} /S`);
    spawnSync(uninstaller, ['/S'], { stdio: 'inherit' });
  }
}

let status = 1;
try {
  if (installed('DisplayVersion')) throw new Error('TarkovFieldbook is installed on this computer already: this test installs and removes it, so it is not run here.');

  // A key for this run alone.
  const password = randomBytes(24).toString('base64url');
  const key = join(work, 'test.key');
  tauri(['signer', 'generate', '--ci', '--password', password, '--write-keys', key], { quiet: true });
  const pubkey = readFileSync(`${key}.pub`, 'utf8').trim();

  // The site the installed program shows: the tests' own, built before by run.mjs or now.
  if (!process.env.TFB_KEEP) buildSite();

  // The older version, in the tests' flavour, installed as a player installs it (without the questions).
  const older = join(work, 'older.json');
  writeFileSync(older, JSON.stringify({ version: OLDER, app: { security: { csp: POLICY } }, plugins: { updater: { pubkey } } }));
  tauri(['build', '--debug', '--ci', '--features', 'e2e', '--config', older]);
  // Each build holds this run's key, whatever key the repository has: a release's build is asked
  // the same of its own key (ci/release.mjs), and here that question is seen to find a key.
  if (!holdsKey(BUILT, pubkey)) throw new Error('The older version was built without the key made for this run.');
  run(setup(OLDER), ['/S']);
  if (installed('DisplayVersion') !== OLDER) throw new Error(`The older version did not install: Windows lists version ${installed('DisplayVersion')}.`);

  // The newer version, as a release is built (but quicker to build: without the optimizing), and signed as a release is.
  const newer = join(work, 'newer.json');
  writeFileSync(newer, JSON.stringify({ plugins: { updater: { pubkey } } }));
  tauri(['build', '--debug', '--ci', '--config', newer]);
  if (!holdsKey(BUILT, pubkey)) throw new Error('The newer version was built without the key made for this run.');
  const signed = setup(NEWER);
  const signature = sign({ file: signed, version: NEWER, key, password });
  if (check(readFileSync(signed), signature, pubkey).version !== NEWER || !existsSync(`${signed}.sig`)) throw new Error(`The newer installer was not signed for version ${NEWER}.`);

  const reporters = ['--test-reporter=spec', '--test-reporter-destination=stdout'];
  if (process.env.GITHUB_ACTIONS) reporters.push(`--test-reporter=${pathToFileURL(join(here, 'annotate.mjs')).href}`, '--test-reporter-destination=stdout');
  const tests = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...reporters, join(here, 'installer', 'update.test.mjs')], {
    stdio: 'inherit',
    env: { ...process.env, TFB_NEWER: NEWER, TFB_OLDER: OLDER, TFB_NEWER_SETUP: signed, TFB_UNINSTALL_KEY: UNINSTALL_KEY },
  });
  status = tests.status ?? 1;
} catch (error) {
  sayError('The update test could not be set up', error.message);
} finally {
  uninstall();
}
process.exit(status);
