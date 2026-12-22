/**
 * Makes the key that updates are signed with. Once: the workflow "Windows app: make the update
 * key" runs it (.github/workflows/desktop-key.yml), and from then on every release is signed.
 *
 *   node ci/key.mjs
 *
 * The key has two halves. The public half goes into tauri.conf.json and so into every program
 * that is built: it can only check a signature. The private half, which signs, is written to
 * src-tauri/update.key locked with a password, and that password comes from the repository's
 * secrets (TAURI_SIGNING_PRIVATE_KEY_PASSWORD in the environment) and is written nowhere. The
 * locked key is in a public repository, so it is exactly as safe as its password is long and
 * random: a short or guessable one is refused here.
 *
 * A second key is never made: programs that are installed trust the first one alone, and a new
 * key would lock them out of their updates.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './minisign.mjs';
import { DESKTOP, KEY, sign, tauri } from './release.mjs';
import { error, notice } from './say.mjs';

/** What is wrong with a password for the key, or null. It never repeats the password. */
export function weak(password) {
  if (!password) return 'There is no password: add the secret TAURI_SIGNING_PRIVATE_KEY_PASSWORD first (see desktop/README.md).';
  if (password !== password.trim() || /[\r\n]/.test(password)) return 'The password starts or ends with a space, or has a line break in it: it was probably pasted with something extra.';
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((kind) => kind.test(password)).length;
  if (password.length < 32 || new Set(password).size < 16 || kinds < 3) {
    return 'The password is too short or too simple. Let a password manager make one: at least 32 random characters, with small and capital letters, digits and signs (at least three of those four kinds).';
  }
  return null;
}

/**
 * Makes the key and writes its halves: the locked private half to `keyFile`, the public half into
 * `configFile` (plugins.updater.pubkey). Throws without writing anything when the key exists
 * already, when the password is weak, or when the new key does not sign and check out.
 */
export function makeKey({ password, keyFile, configFile }) {
  const config = readFileSync(configFile, 'utf8');
  const there = String(JSON.parse(config).plugins?.updater?.pubkey ?? '').trim();
  if (there || existsSync(keyFile)) throw new Error('The update key exists already. It is made once: a new key would lock every installed program out of its updates.');
  const EMPTY = /("pubkey"\s*:\s*)""/g;
  if ([...config.matchAll(EMPTY)].length !== 1) throw new Error('tauri.conf.json has no single empty "pubkey" to fill in.');
  const problem = weak(password);
  if (problem) throw new Error(problem);

  const work = mkdtempSync(join(tmpdir(), 'tfb-key-'));
  try {
    const made = join(work, 'update.key');
    // Nothing of this is shown: the tool prints where it wrote the key, and the password is among what it is told.
    tauri(['signer', 'generate', '--ci', '--password', password, '--write-keys', made], { quiet: true });
    const locked = readFileSync(made, 'utf8').trim();
    const open = readFileSync(`${made}.pub`, 'utf8').trim();

    // Before anything is kept: the new key signs with this password, and its public half agrees.
    const sample = join(work, 'sample.bin');
    writeFileSync(sample, 'a file to sign');
    const said = check(readFileSync(sample), sign({ file: sample, version: '0.0.0', key: made, password }), open);
    if (said.version !== '0.0.0') throw new Error('The new key’s signature does not name the version it was made for.');

    writeFileSync(keyFile, `${locked}\n`);
    writeFileSync(configFile, config.replace(EMPTY, (_, before) => `${before}${JSON.stringify(open)}`));
    return open;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    makeKey({ password: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '', keyFile: KEY, configFile: join(DESKTOP, 'src-tauri', 'tauri.conf.json') });
    notice('The update key is made', 'Its public half is in desktop/src-tauri/tauri.conf.json and its locked private half in desktop/src-tauri/update.key. Keep the password: without it no update can be signed again.');
  } catch (problem) {
    error('The update key was not made', problem.message);
    process.exit(1);
  }
}
