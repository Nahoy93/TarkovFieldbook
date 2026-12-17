/**
 * On Windows the end-to-end tests drive the program's web view (WebView2) through Microsoft's
 * Edge driver, and the two must be of the same version. This finds both on the computer, says
 * which they are, and tells the tests where the driver is (TFB_NATIVE_DRIVER). A GitHub runner has
 * both; when they do not fit, the driver of the web view's version is fetched from Microsoft.
 *
 *   node ci/edgedriver.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, error, notice, warning } from './say.mjs';

if (process.platform !== 'win32') {
  console.log('The Edge driver is for Windows: nothing to do on this system.');
  process.exit(0);
}

const desktop = fileURLToPath(new URL('..', import.meta.url));
/** WebView2's own entry in the list of what Microsoft's updater keeps up to date. */
const WEBVIEW2 = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

/** The version of the WebView2 on this computer, for every user or for this one; null when there is none. */
function webview() {
  for (const key of [`HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\${WEBVIEW2}`, `HKLM\\SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\${WEBVIEW2}`, `HKCU\\Software\\Microsoft\\EdgeUpdate\\Clients\\${WEBVIEW2}`]) {
    const asked = spawnSync('reg', ['query', key, '/v', 'pv'], { encoding: 'utf8' });
    const version = asked.status === 0 ? /pv\s+REG_SZ\s+([\d.]+)/.exec(asked.stdout)?.[1] : null;
    if (version && version !== '0.0.0.0') return version;
  }
  return null;
}

/** The version a driver says it is, or null when it does not run. */
function versionOf(driver) {
  const asked = spawnSync(driver, ['--version'], { encoding: 'utf8' });
  return asked.status === 0 ? (/(\d+\.\d+\.\d+\.\d+)/.exec(asked.stdout)?.[1] ?? null) : null;
}

const major = (version) => version.split('.')[0];

async function fetched(version) {
  const folder = join(desktop, 'target', 'edgedriver', version);
  const driver = join(folder, 'msedgedriver.exe');
  if (existsSync(driver)) return driver;
  mkdirSync(folder, { recursive: true });
  const url = `https://msedgedriver.microsoft.com/${version}/edgedriver_win64.zip`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const zip = join(folder, 'edgedriver.zip');
  writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
  // Windows' own tar opens a zip file (the one in the system folder, not a Unix tar that may be on the path).
  const opened = spawnSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', folder], { encoding: 'utf8' });
  if (opened.status !== 0 || !existsSync(driver)) throw new Error(`The driver's zip file could not be opened: ${opened.stderr || opened.error}`);
  return driver;
}

try {
  const runtime = webview();
  if (!runtime) throw new Error('No WebView2 is installed on this computer, so the program cannot show a window here.');
  let driver = process.env.EDGEWEBDRIVER ? join(process.env.EDGEWEBDRIVER, 'msedgedriver.exe') : null;
  let version = driver && existsSync(driver) ? versionOf(driver) : null;
  let how = 'the one on this computer';
  if (!version || major(version) !== major(runtime)) {
    warning('The Edge driver on this computer does not fit', `WebView2 is ${runtime}, the driver ${version ?? 'missing'}: fetching the driver of that version from Microsoft.`);
    driver = await fetched(runtime);
    version = versionOf(driver);
    how = 'fetched from Microsoft';
    if (!version) throw new Error(`The fetched driver does not run: ${driver}`);
  }
  await env('TFB_NATIVE_DRIVER', driver);
  notice('The web view and its driver', `WebView2 ${runtime}; Edge driver ${version} (${how}) at ${driver}`);
} catch (problem) {
  error('The web view and its driver', problem.message);
  process.exit(1);
}
