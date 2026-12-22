/**
 * Tests of what makes a release: the key, the signature and the decision whether to release.
 * They use Tauri's own tool to make a key and to sign, as the workflow does, with a key made for
 * the test alone.
 *
 *   node --test ci/
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { makeKey, weak } from './key.mjs';
import { check } from './minisign.mjs';
import { DESKTOP, INSTALLER, REPOSITORY, holdsKey, notes, sign, signRelease } from './release.mjs';
import { decide } from './scope.mjs';

const PASSWORD = 'Qm7!vT2#rK9@xL4$wN8%zP3^hB6&jD5*';
const work = mkdtempSync(join(tmpdir(), 'tfb-ci-test-'));
after(() => rmSync(work, { recursive: true, force: true }));

/**
 * The program's configuration as it is before the update key is made: the repository's own, with
 * no public key in it. The repository's has that key from the day it is made, and these tests make
 * keys of their own, so they are the same tests before that day and after it.
 */
const withoutKey = () => readFileSync(join(DESKTOP, 'src-tauri', 'tauri.conf.json'), 'utf8').replace(/("pubkey"\s*:\s*)"[^"]*"/, '$1""');

/** A folder with a copy of the program's configuration, without a key. */
function fresh(name) {
  const folder = mkdtempSync(join(work, `${name}-`));
  const configFile = join(folder, 'tauri.conf.json');
  writeFileSync(configFile, withoutKey());
  return { folder, configFile, keyFile: join(folder, 'update.key') };
}
const pubkeyOf = (configFile) => JSON.parse(readFileSync(configFile, 'utf8')).plugins.updater.pubkey;

describe('the update key', () => {
  test('a password that is short or simple is refused, and never repeated', () => {
    for (const password of ['', 'hunter2', 'a'.repeat(40), 'abcdefghijklmnopqrstuvwxyzabcdefgh', 'Correct horse battery staple 1', ` ${PASSWORD}`, `${PASSWORD}\n`]) {
      const problem = weak(password);
      assert.ok(problem, `"${password}" must be refused`);
      if (password.trim().length > 3) assert.ok(!problem.includes(password.trim()), 'the answer does not repeat the password');
    }
    assert.equal(weak(PASSWORD), null);
  });

  test('a weak password makes no key', () => {
    const at = fresh('weak');
    assert.throws(() => makeKey({ password: 'too short', ...at }), /too short or too simple/);
    assert.equal(existsSync(at.keyFile), false);
    assert.equal(pubkeyOf(at.configFile), '');
  });

  describe('made once', () => {
    let at, pubkey;
    before(() => {
      at = fresh('key');
      pubkey = makeKey({ password: PASSWORD, ...at });
    });

    test('its public half is in the configuration, which is otherwise as it was', () => {
      assert.equal(pubkeyOf(at.configFile), pubkey);
      assert.match(Buffer.from(pubkey, 'base64').toString(), /^untrusted comment: minisign public key: [0-9A-F]+\n/);
      assert.equal(readFileSync(at.configFile, 'utf8').replace(JSON.stringify(pubkey), '""'), withoutKey());
    });

    test('its private half is locked: it is not the key itself, and the password is not in it', () => {
      const locked = readFileSync(at.keyFile, 'utf8');
      assert.match(Buffer.from(locked, 'base64').toString(), /^untrusted comment: rsign encrypted secret key\n/);
      assert.ok(!locked.includes(PASSWORD) && !Buffer.from(locked, 'base64').toString('latin1').includes(PASSWORD));
    });

    test('a built program is known to hold it, or not, by the key’s own text in the program', () => {
      const program = join(at.folder, 'program.exe');
      const around = Buffer.alloc(64, 7);
      writeFileSync(program, Buffer.concat([around, Buffer.from(pubkey), around]));
      assert.equal(holdsKey(program, pubkey), true);
      assert.equal(holdsKey(program, makeKey({ password: PASSWORD, ...fresh('unheld') })), false, 'another key is not this one');
      writeFileSync(program, Buffer.concat([around, Buffer.from(pubkey.slice(1)), around]));
      assert.equal(holdsKey(program, pubkey), false, 'most of the key is not the key');
      assert.equal(holdsKey(program, ''), false, 'no key is held by no program');
    });

    test('a second key is never made', () => {
      const had = readFileSync(at.keyFile, 'utf8');
      assert.throws(() => makeKey({ password: PASSWORD, ...at }), /exists already/);
      assert.equal(readFileSync(at.keyFile, 'utf8'), had);
      assert.equal(pubkeyOf(at.configFile), pubkey);
    });

    test('a file signed with it checks out against the public half, for the version it was signed for', () => {
      const file = join(at.folder, 'setup.exe');
      writeFileSync(file, 'an installer');
      const signature = sign({ file, version: '1.2.3', key: at.keyFile, password: PASSWORD });
      const said = check(readFileSync(file), signature, pubkey);
      assert.equal(said.version, '1.2.3');
      assert.equal(said.file, 'setup.exe');
    });

    test('a changed file, a changed version and another key are all refused', () => {
      const file = join(at.folder, 'setup2.exe');
      writeFileSync(file, 'an installer');
      const signature = sign({ file, version: '1.2.3', key: at.keyFile, password: PASSWORD });
      assert.throws(() => check(Buffer.from('an installer, changed'), signature, pubkey), /does not fit the file/);
      const renamed = Buffer.from(Buffer.from(signature, 'base64').toString().replace('version:1.2.3', 'version:9.9.9')).toString('base64');
      assert.throws(() => check(readFileSync(file), renamed, pubkey), /trusted comment/);
      const other = fresh('other');
      const another = makeKey({ password: PASSWORD, ...other });
      assert.throws(() => check(readFileSync(file), signature, another), /another key/);
    });

    test('the wrong password signs nothing', () => {
      const file = join(at.folder, 'setup3.exe');
      writeFileSync(file, 'an installer');
      assert.throws(() => sign({ file, version: '1.2.3', key: at.keyFile, password: `${PASSWORD}x` }), /could not be signed/);
      assert.equal(existsSync(`${file}.sig`), false);
    });

    test('a release is signed for its version, and latest.json says where it is', () => {
      const folder = mkdtempSync(join(work, 'release-'));
      const bytes = Buffer.from('the installer of a release');
      writeFileSync(join(folder, INSTALLER), bytes);
      const release = { version: '0.3.0', tag: 'desktop-v0.3.0', commit: 'abcdef0123456789', installer: INSTALLER, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), updates: true, pubkey };
      writeFileSync(join(folder, 'release.json'), JSON.stringify(release));
      signRelease(folder, { key: at.keyFile, pubkey, password: PASSWORD });
      const latest = JSON.parse(readFileSync(join(folder, 'latest.json'), 'utf8'));
      assert.equal(latest.version, '0.3.0');
      assert.ok(!Number.isNaN(Date.parse(latest.pub_date)));
      const windows = latest.platforms['windows-x86_64'];
      assert.equal(windows.url, `${REPOSITORY}/releases/download/desktop-v0.3.0/${INSTALLER}`);
      assert.equal(check(bytes, windows.signature, pubkey).version, '0.3.0');

      notes(folder);
      const text = readFileSync(join(folder, 'notes.md'), 'utf8');
      assert.match(text, /updates itself/);
      assert.match(text, new RegExp(release.sha256));

      // An installer that is not the one that was built, or was built with another key, is not signed.
      writeFileSync(join(folder, INSTALLER), 'another installer');
      assert.throws(() => signRelease(folder, { key: at.keyFile, pubkey, password: PASSWORD }), /checksum differs/);
      writeFileSync(join(folder, INSTALLER), bytes);
      assert.throws(() => signRelease(folder, { key: at.keyFile, pubkey: 'another', password: PASSWORD }), /another public key/);
      assert.throws(() => signRelease(folder, { key: at.keyFile, pubkey, password: '' }), /password is not there/);
      writeFileSync(join(folder, 'release.json'), JSON.stringify({ ...release, updates: false, pubkey: '' }));
      assert.throws(() => signRelease(folder, { key: at.keyFile, pubkey, password: PASSWORD }), /nothing to sign/);
      notes(folder);
      assert.match(readFileSync(join(folder, 'notes.md'), 'utf8'), /does not update itself/);
    });
  });
});

describe('what a run is to do', () => {
  const run = (given) => decide({ event: 'push', onMain: false, changed: [], keySetUp: false, released: false, unsigned: false, version: '0.1.0', ...given });

  test('a change to the site alone is not built on Windows', () => {
    assert.deepEqual(run({ changed: ['src/App.tsx', 'package.json'] }), { windows: false, publish: 'no', why: 'a release is made from main only' });
  });

  test('a change to the program, or to what builds it, is', () => {
    assert.equal(run({ changed: ['src/App.tsx', 'desktop/core/src/find.rs'] }).windows, true);
    assert.equal(run({ changed: ['.github/workflows/desktop.yml'] }).windows, true);
    assert.equal(run({ changed: ['.github/workflows/ci.yml', 'desktopish/file'] }).windows, false);
  });

  test('when the changes cannot be told, or the run was started by hand, everything runs', () => {
    assert.equal(run({ changed: null }).windows, true);
    assert.equal(run({ event: 'workflow_dispatch', changed: null }).windows, true);
  });

  test('a branch never releases, whatever it holds', () => {
    assert.equal(run({ keySetUp: true, changed: ['desktop/Cargo.toml'] }).publish, 'no');
    assert.match(run({ event: 'workflow_dispatch', unsigned: true }).problem, /from main only/);
  });

  test('main releases by itself only with the key, and only a version that has no release', () => {
    assert.deepEqual(run({ onMain: true, changed: ['desktop/Cargo.toml'] }), { windows: true, publish: 'no', why: 'the update key is not set up (see desktop/README.md)' });
    assert.deepEqual(run({ onMain: true, keySetUp: true, changed: ['desktop/Cargo.toml'] }), { windows: true, publish: 'signed', why: '' });
    assert.deepEqual(run({ onMain: true, keySetUp: true, released: true, changed: ['desktop/x'] }), { windows: true, publish: 'no', why: 'version 0.1.0 is released already' });
    // A release that is due is made also when the push itself changed the site alone.
    assert.deepEqual(run({ onMain: true, keySetUp: true, changed: ['src/App.tsx'] }), { windows: true, publish: 'signed', why: '' });
    assert.equal(run({ onMain: true, keySetUp: true, released: true, changed: ['src/App.tsx'] }).windows, false);
  });

  test('a release that does not update itself is made only when asked for by hand, on main, without the key', () => {
    const asked = { event: 'workflow_dispatch', onMain: true, changed: null, unsigned: true };
    assert.deepEqual(run(asked), { windows: true, publish: 'unsigned', why: '' });
    assert.match(run({ ...asked, keySetUp: true }).problem, /releases are signed/);
    assert.match(run({ ...asked, released: true }).problem, /released already/);
    assert.match(run({ ...asked, event: 'push' }).problem, /from main only/);
  });
});
