/**
 * What the program never does, looked for in its own source. ADR-001 and desktop/README.md promise
 * it, and a change that broke a promise should not pass quietly:
 *
 * - it does not look for, open or read another program's process (the game's least of all);
 * - it sends no keys or clicks to another program, and listens to no keyboard but for the keys
 *   Windows hands it;
 * - it takes no picture of the screen and draws nothing over another window;
 * - a page gets the bridge's own commands and nothing else, and only the published site gets them;
 * - it updates itself only from this project's releases on GitHub, over https, by the signature.
 *
 * This reads the source of the two crates, their own dependencies by name, and the configuration.
 * It does not read the code of the dependencies (Tauri and its plugins), which are the same for
 * every Tauri program.
 *
 *   node ci/promises.mjs                     the source and the configuration
 *   node ci/promises.mjs --release <file>    … and a built program: it must not be a test build
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { error, notice } from './say.mjs';

const desktop = fileURLToPath(new URL('..', import.meta.url));
const broken = [];
const breaks = (what) => broken.push(what);

/** Calls of Windows, and words of Tauri, that would break a promise. */
const NEVER = {
  'another program’s process': [
    'OpenProcess',
    'CreateToolhelp32Snapshot',
    'Process32First',
    'Process32Next',
    'EnumProcesses',
    'EnumProcessModules',
    'ReadProcessMemory',
    'WriteProcessMemory',
    'VirtualAllocEx',
    'CreateRemoteThread',
    'NtQuerySystemInformation',
    'QueryFullProcessImageName',
    'GetWindowThreadProcessId',
    'GetModuleBaseName',
  ],
  'keys or clicks to another program, or a hook on the keyboard': ['SendInput', 'keybd_event', 'mouse_event', 'PostMessage', 'SendMessage', 'SetWindowsHookEx', 'RegisterRawInputDevices', 'GetRawInputData'],
  'a picture of the screen': ['BitBlt', 'PrintWindow', 'GetDC', 'GetWindowDC', 'IDXGIOutputDuplication', 'GraphicsCapture'],
  'another program’s window': ['FindWindow', 'EnumWindows', 'GetForegroundWindow', 'SetForegroundWindow', 'SetParent'],
  'a window over the game': ['always_on_top', 'WS_EX_TOPMOST', 'WS_EX_LAYERED', 'set_ignore_cursor_events', 'transparent('],
};

/** Crates that exist to do what the program never does. */
const NEVER_CRATES = ['sysinfo', 'enigo', 'rdev', 'device_query', 'inputbot', 'winput', 'screenshots', 'xcap', 'scrap', 'windows-capture', 'process-memory', 'read-process-memory', 'proc-maps', 'dll-syringe'];

function sources(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.rs') ? [path] : [];
  });
}

/** The code of a source file: what the comments say is not what the program does. */
const code = (text) =>
  text
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, ''))
    .join('\n');

// 1. The source of the two crates.
const files = [...sources(join(desktop, 'core', 'src')), ...sources(join(desktop, 'src-tauri', 'src')), join(desktop, 'src-tauri', 'build.rs')];
for (const file of files) {
  const text = code(readFileSync(file, 'utf8'));
  for (const [promise, words] of Object.entries(NEVER))
    for (const word of words) if (text.includes(word)) breaks(`${file.slice(desktop.length)} uses ${word}: the program never touches ${promise}.`);
}

// 2. Their own dependencies.
for (const crate of ['core', 'src-tauri']) {
  const manifest = readFileSync(join(desktop, crate, 'Cargo.toml'), 'utf8');
  const names = [...manifest.matchAll(/^([A-Za-z0-9_-]+)\s*=/gm)].map((m) => m[1]);
  for (const name of names) if (NEVER_CRATES.includes(name)) breaks(`${crate}/Cargo.toml depends on ${name}.`);
}

// 3. What the pages may ask for.
const capability = (name) => JSON.parse(readFileSync(join(desktop, 'src-tauri', 'capabilities', `${name}.json`), 'utf8'));
const site = capability('site');
if (JSON.stringify(site.remote?.urls) !== JSON.stringify(['https://nahoy93.github.io/TarkovFieldbook/*'])) breaks(`capabilities/site.json lets in ${JSON.stringify(site.remote?.urls)}: only the published site gets the bridge.`);
if (site.local !== false) breaks('capabilities/site.json is also for the program’s own start page.');
for (const permission of site.permissions) if (!/^allow-bridge-[a-z]+$/.test(permission)) breaks(`capabilities/site.json gives the site ${permission}: only the bridge’s own commands.`);
const start = capability('start');
if (JSON.stringify(start.permissions) !== JSON.stringify(['allow-start-info'])) breaks(`capabilities/start.json gives the start page ${JSON.stringify(start.permissions)}.`);
const capabilities = readdirSync(join(desktop, 'src-tauri', 'capabilities')).sort();
if (JSON.stringify(capabilities) !== JSON.stringify(['site.json', 'start.json'])) breaks(`There are other capabilities than the two known ones: ${capabilities.join(', ')}.`);

// 4. Where updates come from.
const config = JSON.parse(readFileSync(join(desktop, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const updater = config.plugins?.updater ?? {};
const endpoints = updater.endpoints ?? [];
if (!endpoints.length || !endpoints.every((url) => url.startsWith('https://github.com/Nahoy93/TarkovFieldbook/releases/'))) breaks(`The program would ask ${JSON.stringify(endpoints)} for updates: only this project’s releases on GitHub.`);
for (const danger of ['dangerousInsecureTransportProtocol', 'dangerousAcceptInvalidCerts', 'dangerousAcceptInvalidHostnames', 'allowDowngrades']) if (updater[danger]) breaks(`tauri.conf.json turns on ${danger} for updates.`);
if (updater.requireSignedVersion !== true) breaks('tauri.conf.json does not require an update’s signature to name its version.');
if (config.bundle?.createUpdaterArtifacts) breaks('tauri.conf.json turns on createUpdaterArtifacts: a release is signed in a step of its own (ci/release.mjs), the only one that may read the key’s password.');
if (Boolean(String(updater.pubkey ?? '').trim()) !== existsSync(join(desktop, 'src-tauri', 'update.key'))) breaks('The update key is half set up: its public half (tauri.conf.json) and its locked private half (src-tauri/update.key) come and go together.');
if (config.app?.withGlobalTauri) breaks('tauri.conf.json puts Tauri’s own interface on every page.');
if ((config.app?.windows ?? []).length) breaks('tauri.conf.json makes a window: the program makes its one window itself (lib.rs).');
if (config.bundle?.windows?.nsis?.installMode !== 'currentUser') breaks('The installer is not for the player’s own account only.');

// 5. A built program is not a test build: those take their folders and the site’s address from the environment.
const release = process.argv.indexOf('--release');
if (release > 0) {
  const file = process.argv[release + 1];
  const program = readFileSync(file);
  for (const mark of ['TFB_SITE', 'TFB_UPDATE_URL', 'TFB_DATA']) if (program.includes(Buffer.from(mark))) breaks(`${file} is a build for the tests (it knows ${mark}): a release is never built with the feature e2e.`);
}

if (broken.length) {
  for (const what of broken) error('A promise of the Windows app is broken', what);
  process.exit(1);
}
notice('The Windows app keeps its promises', `${files.length} source files, both crates’ dependencies, the capabilities and the update configuration were read${release > 0 ? ', and the built program is not a test build' : ''}.`);
