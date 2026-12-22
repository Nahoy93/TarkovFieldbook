/**
 * An installed program updates itself, on Windows, with real installers (installer.mjs builds them
 * and installs the older one). The program is started as a player starts it and is not driven: it
 * finds the newer version a moment after its start and installs it by itself, since no game is
 * running. The tests watch from outside: what Windows lists as installed, which programs run, and
 * what the program wrote down.
 *
 * In place of GitHub, this computer answers the question "is a newer version out" and serves the
 * installer, so each test can serve something else: an installer that was changed on the way, a
 * release claimed to be another version than the one that was signed, and the genuine one.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { latest } from '../../ci/release.mjs';
import { alive } from '../app.mjs';
import { Game } from '../game.mjs';
import { serveSite } from '../site.mjs';
import { until } from '../webdriver.mjs';

const { TFB_NEWER: NEWER, TFB_OLDER: OLDER, TFB_NEWER_SETUP: SETUP, TFB_UNINSTALL_KEY: KEY } = process.env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A value of the program's entry in Windows' list of installed programs, or null. */
function listed(value) {
  const asked = spawnSync('reg', ['query', KEY, '/v', value], { encoding: 'utf8' });
  return asked.status === 0 ? (new RegExp(`${value}\\s+REG_SZ\\s+(.+)`).exec(asked.stdout)?.[1].trim() ?? null) : null;
}

/** The installed program's file. */
const program = () => join(dirname(listed('UninstallString').replaceAll('"', '')), listed('MainBinaryName'));

/** The process ids of the program's running copies. */
function running() {
  const out = spawnSync('tasklist', ['/FI', 'IMAGENAME eq tarkovfieldbook.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).stdout ?? '';
  return [...out.matchAll(/^"tarkovfieldbook\.exe","(\d+)"/gim)].map((m) => Number(m[1]));
}

const stopAll = () => spawnSync('taskkill', ['/F', '/IM', 'tarkovfieldbook.exe'], { stdio: 'ignore' });

/** What a test build wrote in its data folder: a file's text, or '' when it is not there. */
const wrote = (game, name) => (existsSync(join(game.data, name)) ? readFileSync(join(game.data, name), 'utf8') : '');
const remembered = (game) => JSON.parse(wrote(game, 'settings.json') || '{}');

/**
 * This computer in GitHub's place. `serve.version` is the version the answer names, and
 * `serve.changed` serves the installer with one byte flipped.
 */
async function serveUpdates() {
  const setup = readFileSync(SETUP);
  const signature = readFileSync(`${SETUP}.sig`, 'utf8').trim();
  const serve = { version: NEWER, changed: false };
  const asked = [];
  let address = '';
  const server = createServer((request, response) => {
    asked.push(request.url);
    if (request.url === '/latest.json') {
      // The answer as a release gives it (latest.json), but for the installer on this computer.
      const answer = latest({ version: serve.version, signature, url: `${address}/setup.exe`, notes: 'A test' });
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    } else if (request.url === '/setup.exe') {
      let bytes = setup;
      if (serve.changed) {
        bytes = Buffer.from(setup);
        bytes[bytes.length >> 1] ^= 0xff;
      }
      response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': bytes.length }).end(bytes);
    } else response.writeHead(404).end();
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  address = `http://127.0.0.1:${server.address().port}`;
  return { url: `${address}/latest.json`, serve, asked, close: () => new Promise((done) => server.close(done)) };
}

let site, updates;
before(async () => {
  site = await serveSite();
  updates = await serveUpdates();
});
after(async () => {
  stopAll();
  await updates?.close();
  site?.close();
});

/**
 * Starts the installed program as a player does, with a data folder of its own and no game on the
 * computer. It is told to ask this computer for a newer version, unless `env` says otherwise.
 */
function start(game, env = {}) {
  const child = spawn(program(), [], {
    env: { ...process.env, TFB_SITE: site.url, TFB_DATA: game.data, TFB_LOGS: '', TFB_SHOTS: '', TFB_UPDATE_URL: updates.url, ...env },
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  return child.pid;
}

/** What is known when a wait runs out: enough to tell why from the run's annotations. */
const state = (game) =>
  `Windows lists version ${listed('DisplayVersion')}; running: [${running().join(', ')}]; the program remembers ${JSON.stringify(remembered(game))}; its update errors: ${wrote(game, 'update-errors.txt').trim() || 'none'}; asked of this computer: ${updates.asked.join(' ')}`;

describe('an installed program and a newer version that is out', () => {
  test('the older version is installed, in the player’s own programs folder', () => {
    assert.equal(listed('DisplayVersion'), OLDER);
    assert.ok(existsSync(program()), program());
    assert.ok(program().toLowerCase().startsWith(process.env.LOCALAPPDATA.toLowerCase()), `installed for this user only: ${program()}`);
    assert.ok(!program().toLowerCase().includes('\\temp\\'), 'not in a temporary folder');
  });

  test('told no address to ask, the tests’ build asks nobody: a test never reaches GitHub, or installs from it', async () => {
    const game = new Game();
    const askedBefore = updates.asked.length;
    const pid = start(game, { TFB_UPDATE_URL: '' });
    try {
      await until('the program to have started', () => wrote(game, 'pid.txt') !== '', 60_000, 500);
      // Well past the moment a program that updates itself asks, a few seconds after its start.
      await sleep(15_000);
      assert.equal(wrote(game, 'update-errors.txt'), '', 'it asked nobody, so no answer could fail');
      assert.equal(remembered(game).newer ?? null, null, 'it heard of no newer version');
      assert.equal(remembered(game).tried ?? null, null, 'and began no install');
      assert.equal(updates.asked.length, askedBefore, 'this computer was not asked either');
      assert.equal(listed('DisplayVersion'), OLDER);
      assert.ok(alive(pid), 'the program runs on');
    } finally {
      stopAll();
      game.remove();
    }
  });

  test('an installer that was changed on the way is refused: its signature does not fit', async () => {
    const game = new Game();
    updates.serve.changed = true;
    const pid = start(game);
    try {
      await until('the install to be refused', () => wrote(game, 'update-errors.txt').trim().length > 0, 90_000, 500).catch((error) => {
        throw new Error(`${error.message}. ${state(game)}`);
      });
      await sleep(3000);
      assert.match(wrote(game, 'update-errors.txt'), /signature/i, 'it was the signature that stopped it');
      assert.equal(listed('DisplayVersion'), OLDER, 'nothing was installed');
      assert.ok(alive(pid), 'the program runs on');
      assert.deepEqual(remembered(game).tried, { version: NEWER, times: 1 });
      assert.ok(updates.asked.includes('/setup.exe'), 'the installer was fetched, and then refused');
    } finally {
      updates.serve.changed = false;
      stopAll();
      game.remove();
    }
  });

  test('a release said to be another version than the one that was signed is refused', async () => {
    const game = new Game();
    updates.serve.version = '99.0.0';
    const pid = start(game);
    try {
      await until('the install to be refused', () => wrote(game, 'update-errors.txt').trim().length > 0, 90_000, 500).catch((error) => {
        throw new Error(`${error.message}. ${state(game)}`);
      });
      await sleep(3000);
      assert.match(wrote(game, 'update-errors.txt'), /signed for version/i, 'it was the signed version that stopped it');
      assert.equal(listed('DisplayVersion'), OLDER, 'nothing was installed');
      assert.ok(alive(pid), 'the program runs on');
    } finally {
      updates.serve.version = NEWER;
      stopAll();
      game.remove();
    }
  });

  test('the genuine newer version is installed by itself, and the program starts again', async () => {
    const game = new Game();
    const pid = start(game);
    try {
      await until('Windows to list the newer version', () => listed('DisplayVersion') === NEWER, 240_000, 1000).catch((error) => {
        throw new Error(`${error.message}. ${state(game)}`);
      });
      assert.equal(wrote(game, 'update-errors.txt'), '', 'nothing went wrong on the way');
      assert.deepEqual(remembered(game).tried, { version: NEWER, times: 1 });
      await until('the older program to have ended', () => !alive(pid), 30_000, 500);
      // The installer starts the new version when it is done.
      await until('the newer program to run', () => running().some((other) => other !== pid), 90_000, 1000).catch((error) => {
        throw new Error(`${error.message}. ${state(game)}`);
      });
      assert.ok(existsSync(program()));
    } finally {
      stopAll();
      game.remove();
    }
  });
});
