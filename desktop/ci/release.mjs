/**
 * Builds a release's installer and what goes with it. The workflow runs its parts
 * (.github/workflows/desktop.yml); each also runs by hand:
 *
 *   node ci/release.mjs build <folder> [--without-updates]
 *       builds the program and its installer (on Windows), and puts the installer in <folder>
 *       under the name a release has it by, with release.json beside it saying what it is.
 *       --without-updates: a program that does not update itself (a branch's build to try out,
 *       or a release made before the update key exists).
 *   node ci/release.mjs sign <folder>
 *       signs the installer with the update key (its password comes from the environment, as
 *       TAURI_SIGNING_PRIVATE_KEY_PASSWORD), checks the signature against the public key the
 *       program was built with, and writes latest.json: what an installed program reads to
 *       learn that a newer version is out.
 *   node ci/release.mjs notes <folder>
 *       writes the release's text (notes.md).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './minisign.mjs';
import { error, notice } from './say.mjs';

export const DESKTOP = fileURLToPath(new URL('..', import.meta.url));
export const REPOSITORY = 'https://github.com/Nahoy93/TarkovFieldbook';
/** The installer's name in a release: the same for every version, so one link always gives the newest. */
export const INSTALLER = 'TarkovFieldbook-setup.exe';
/** The update key's private half, locked with a password that only the repository's secrets hold. */
export const KEY = join(DESKTOP, 'src-tauri', 'update.key');
const CONFIG = join(DESKTOP, 'src-tauri', 'tauri.conf.json');

/** The program's version: the workspace's, in desktop/Cargo.toml. */
export const version = () => /^version\s*=\s*"([^"]+)"/m.exec(readFileSync(join(DESKTOP, 'Cargo.toml'), 'utf8'))[1];
/** A version's tag, and so its release's address. */
export const tagOf = (v) => `desktop-v${v}`;
/** The public half of the update key that the program is built with; '' while there is no key. */
export const builtKey = () => String(JSON.parse(readFileSync(CONFIG, 'utf8')).plugins?.updater?.pubkey ?? '').trim();
/**
 * Whether a built program holds a public key. A program is built with its key in it as the text
 * that tauri.conf.json has the key as, so that text is looked for in the program's file.
 */
export const holdsKey = (program, pubkey) => pubkey !== '' && readFileSync(program).includes(Buffer.from(pubkey));
/** Whether the update key is set up: both halves are there. One half alone is a mistake. */
export function keySetUp() {
  const [open, locked] = [builtKey() !== '', existsSync(KEY)];
  if (open !== locked) throw new Error(`The update key is half set up: ${open ? 'tauri.conf.json names a public key but src-tauri/update.key is missing' : 'src-tauri/update.key is there but tauri.conf.json names no public key'}.`);
  return open;
}

/** Runs Tauri's command line tool, as desktop/package.json installs it. */
export function tauri(args, { env = {}, quiet = false } = {}) {
  const done = spawnSync(process.execPath, [join(DESKTOP, 'node_modules', '@tauri-apps', 'cli', 'tauri.js'), ...args], {
    cwd: DESKTOP,
    env: { ...process.env, ...env },
    stdio: quiet ? 'ignore' : 'inherit',
  });
  if (done.error) throw done.error;
  // What was asked is not repeated here: a key's password may be among it.
  if (done.status !== 0) throw new Error(`tauri ${args[0]} ${args[1] ?? ''} ended with ${done.status}`);
}

/**
 * Signs a file as a release's installer is signed, for one version: the signature names the
 * version, so an installed program can refuse a release that claims to be another. Returns the
 * signature as latest.json holds it.
 */
export function sign({ file, version: v, key, password }) {
  // The locked key is handed over as text, without the line end its file may have (the tool takes
  // no other character around it), and the password beside it: neither is on the command line.
  const env = { ...process.env, TAURI_SIGNING_PRIVATE_KEY: readFileSync(key, 'utf8').trim(), TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password };
  delete env.TAURI_SIGNING_PRIVATE_KEY_PATH;
  const done = spawnSync(process.execPath, [join(DESKTOP, 'node_modules', '@tauri-apps', 'cli', 'tauri.js'), 'signer', 'sign', '--app-version', v, file], {
    cwd: DESKTOP,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  });
  if (done.error) throw done.error;
  if (done.status !== 0) throw new Error(`The file could not be signed: ${done.stderr.trim().slice(-600) || `tauri signer sign ended with ${done.status}`}`);
  return readFileSync(`${file}.sig`, 'utf8').trim();
}

/** What an installed program reads to learn that a newer version is out, and where from. */
export function latest({ version: v, signature, url, notes = '', date = new Date() }) {
  return { version: v, notes, pub_date: date.toISOString(), platforms: { 'windows-x86_64': { signature, url } } };
}

const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const read = (folder) => JSON.parse(readFileSync(join(folder, 'release.json'), 'utf8'));

function build(folder, withoutUpdates) {
  if (process.platform !== 'win32') throw new Error('The installer is built on Windows.');
  const v = version();
  const updates = keySetUp() && !withoutUpdates;
  const args = ['build', '--ci'];
  if (builtKey() && !updates) {
    // Built without the public key, the program does not look for updates at all.
    const config = join(mkdtempSync(join(tmpdir(), 'tfb-release-')), 'without-updates.json');
    writeFileSync(config, JSON.stringify({ plugins: { updater: { pubkey: '' } } }));
    args.push('--config', config);
  }
  tauri(args);

  // The program that was built is asked, not the configuration it was built from: it holds the
  // update key's public half exactly when it is to update itself. A build to try out that held the
  // key would install the next release over itself, and a release without it would never update.
  if (builtKey() && holdsKey(join(DESKTOP, 'target', 'release', 'tarkovfieldbook.exe'), builtKey()) !== updates) {
    throw new Error(
      updates
        ? 'The program that was built does not hold the update key that tauri.conf.json names: it could never update itself.'
        : 'The program that was built holds the update key, though it was to be built without it: it would install the next release over itself.',
    );
  }

  const bundles = join(DESKTOP, 'target', 'release', 'bundle', 'nsis');
  const made = readdirSync(bundles).filter((file) => file.endsWith('-setup.exe'));
  const mine = made.filter((file) => file.includes(`_${v}_`));
  if (mine.length !== 1) throw new Error(`Expected one installer of version ${v} in ${bundles}, found: ${made.join(', ') || 'none'}`);
  mkdirSync(folder, { recursive: true });
  const installer = join(folder, INSTALLER);
  copyFileSync(join(bundles, mine[0]), installer);
  const bytes = readFileSync(installer);
  const release = {
    version: v,
    tag: tagOf(v),
    commit: process.env.GITHUB_SHA ?? null,
    installer: INSTALLER,
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    updates,
    pubkey: updates ? builtKey() : '',
  };
  writeFileSync(join(folder, 'release.json'), `${JSON.stringify(release, null, 2)}\n`);
  notice('The installer is built', `${INSTALLER}, version ${v}, ${megabytes(bytes.length)}. ${updates ? 'It updates itself.' : 'It does not update itself.'} SHA-256 ${release.sha256}`);
}

/**
 * Signs the installer in `folder` and writes latest.json beside it. `key` is the update key's
 * file, `pubkey` the public half the program was built with, `password` what unlocks the key.
 */
export function signRelease(folder, { key, pubkey, password }) {
  const release = read(folder);
  if (!release.updates) throw new Error('This installer was built without updates: there is nothing to sign.');
  if (!pubkey || release.pubkey !== pubkey) throw new Error('The installer was built with another public key than the one in tauri.conf.json.');
  if (!password) throw new Error('The update key’s password is not there: the secret TAURI_SIGNING_PRIVATE_KEY_PASSWORD is not set, or this run may not read it (see desktop/README.md).');
  const installer = join(folder, release.installer);
  const bytes = readFileSync(installer);
  if (createHash('sha256').update(bytes).digest('hex') !== release.sha256) throw new Error('The installer is not the one that was built: its checksum differs.');
  const signature = sign({ file: installer, version: release.version, key, password });
  // A second opinion, as an installed program will have it: by the public key it was built with.
  const said = check(bytes, signature, pubkey);
  if (said.version !== release.version) throw new Error(`The signature names version ${said.version}, not ${release.version}.`);
  const url = `${REPOSITORY}/releases/download/${release.tag}/${release.installer}`;
  writeFileSync(join(folder, 'latest.json'), `${JSON.stringify(latest({ version: release.version, signature, url, notes: `TarkovFieldbook for Windows ${release.version}` }), null, 2)}\n`);
  notice('The installer is signed', `Version ${release.version}: the signature fits the installer and the public key in tauri.conf.json, and names the version.`);
}

/** Writes the release's text (notes.md) in `folder`. */
export function notes(folder) {
  const release = read(folder);
  const text = [
    `Download **${release.installer}** below and run it. Windows warns about a program it does not know: choose "More info" and then "Run anyway". The program is installed for you alone, and is removed like any other program.`,
    '',
    'It shows the TarkovFieldbook site in a window of its own and follows the game for it: it reads the text of the game’s logs and the names of its screenshots, and never touches the game itself. What it does and does not do is written down in [desktop/README.md](https://github.com/Nahoy93/TarkovFieldbook/blob/main/desktop/README.md).',
    '',
    release.updates
      ? 'From here on it updates itself: a newer version is installed when the program starts and the game is not running, and each one is checked against the key this program was built with.'
      : 'This version does not update itself: a later version is installed by downloading it here.',
    '',
    `Version ${release.version}${release.commit ? `, built from ${release.commit.slice(0, 7)}` : ''}. SHA-256 of the installer: \`${release.sha256}\``,
    '',
  ].join('\n');
  writeFileSync(join(folder, 'notes.md'), text);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, folder, ...flags] = process.argv.slice(2);
  try {
    if (!folder) throw new Error('usage: node ci/release.mjs build|sign|notes <folder> [--without-updates]');
    const out = resolve(folder);
    if (command === 'build') build(out, flags.includes('--without-updates'));
    else if (command === 'sign') signRelease(out, { key: KEY, pubkey: keySetUp() ? builtKey() : '', password: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '' });
    else if (command === 'notes') notes(out);
    else throw new Error(`Not a command: ${command}`);
  } catch (problem) {
    error(`The release: ${command ?? 'nothing asked'}`, problem.message);
    process.exit(1);
  }
}
