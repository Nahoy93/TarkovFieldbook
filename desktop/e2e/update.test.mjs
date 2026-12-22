/**
 * The program updates itself, in the real app. The test build is told that a newer version is out
 * (TFB_UPDATE) and, in place of downloading and running an installer, writes down that it
 * "installed" it and ends, as the real one ends for its installer. So the tests are about when the
 * app updates and what it shows; that a signed installer really installs is tested on Windows,
 * with a real installer (the workflow).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { alive, ask, atSite, picture, startApp } from './app.mjs';
import { Game } from './game.mjs';
import { serveSite } from './site.mjs';
import { until } from './webdriver.mjs';

/** The newer version the test build pretends is out. */
const NEWER = '9.9.9';
const UPDATING = { TFB_UPDATE: NEWER };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ago = (minutes) => new Date(Date.now() - minutes * 60_000);
const shows = (s, css) => s.run('return !!document.querySelector(arguments[0]);', css);
const words = (s, css) => s.run(`return [...document.querySelectorAll(arguments[0])].map((e) => e.textContent).join(' | ');`, css);
/**
 * Whether the app says that an install did not take. The app speaks the computer's language, so the
 * words are looked for in both of its languages.
 */
const FAILED = ['could not be installed', 'gick inte att installera'];
const saysItFailed = async (s) => {
  const said = await words(s, '.toast');
  return FAILED.some((text) => said.includes(text));
};
/** What the shell remembers between starts. */
const remembered = (game) => JSON.parse(readFileSync(join(game.data, 'settings.json'), 'utf8'));
/** The version the test build "installed", if it did. */
const installed = (game) => (existsSync(join(game.data, 'updated.txt')) ? readFileSync(join(game.data, 'updated.txt'), 'utf8') : null);

/** The game last wrote to its log this many minutes ago. */
function silentFor(game, session, minutes) {
  for (const log of ['application', 'notifications']) {
    const file = game.file(session, log);
    if (existsSync(file)) utimesSync(file, ago(minutes), ago(minutes));
  }
}

async function openSettings(s) {
  await s.click(await s.find('.rail button.nv:last-of-type'));
  await until('the settings', () => shows(s, '.appver'));
  await s.run(`document.querySelector('.appver').scrollIntoView({ block: 'center' })`);
}

async function closePanel(s) {
  await s.click(await s.find('.sheet > .hd .btn.ghost.ic'));
  await until('the panel to close', async () => !(await shows(s, '.sheet')));
}

/** The first start's intro and its offer to follow the game, answered. */
async function firstStart(s, follow) {
  await until('the intro', () => shows(s, '.onb'), 30000);
  await s.click(await s.find('.onb footer .btn.ghost'));
  await until('the offer', () => shows(s, '.banner.offer'));
  await s.click(await s.find(follow ? '.banner.offer .btn:not(.ghost)' : '.banner.offer .btn.ghost'));
  await until('the offer to go', async () => !(await shows(s, '.banner.offer')));
}

let site;
before(async () => {
  site = await serveSite();
});
after(() => site.close());

describe('a new version of the program, with a game on the computer', () => {
  let game, app, s, session;
  const start = async () => {
    app = await startApp({ site, game, env: UPDATING });
    s = app.session;
    await atSite(s, site);
  };

  before(async () => {
    game = new Game();
    // The game is running: it wrote to its log just now.
    session = game.session(ago(3));
    game.app(session, ago(3), 'Session mode: Regular');
    game.app(session, new Date(), 'SelectProfile ProfileId:5f0a1b2c3d4e5f6a7b8c9d0e AccountId:1234567');
    await start();
    await firstStart(s, true);
  });
  after(async () => {
    await app?.gone(0);
    game?.remove();
  });

  test('is told of and not installed while the game seems to be running', async () => {
    await until('the app to say a new version is out', () => shows(s, '.banner.appupd .btn'), 20000);
    assert.match(await words(s, '.banner.appupd span'), new RegExp(NEWER.replaceAll('.', '\\.')));
    await picture(s, 'app-update-offer');
    assert.equal(installed(game), null);
    assert.ok(alive(app.pid()), 'the app is still running');
    // The shell remembers the version for the next start, and has begun no install.
    const kept = remembered(game);
    assert.equal(kept.newer, NEWER);
    assert.equal(kept.tried ?? null, null);
  });

  test('the settings show the version, the new one, and that new versions install by themselves', async () => {
    await openSettings(s);
    const said = await words(s, '.appver p');
    assert.match(said, /0\.1\.0/);
    assert.match(said, new RegExp(NEWER.replaceAll('.', '\\.')));
    assert.equal(await s.run(`return document.querySelector('.appver .tgl').getAttribute('aria-checked')`), 'true');
    assert.equal(await shows(s, '.appver a.btn'), false, 'no need to get it by hand');
    await picture(s, 'app-update-settings');
  });

  test('a player who turned that off is only told, also when the game is silent', async () => {
    await s.click(await s.find('.appver .tgl'));
    assert.equal(await s.run(`return document.querySelector('.appver .tgl').getAttribute('aria-checked')`), 'false');
    await closePanel(s);
    await app.stop();
    silentFor(game, session, 30);
    await start();
    await until('the app to say a new version is out', () => shows(s, '.banner.appupd .btn'), 20000);
    // Past the shell's own look for a newer version, a few seconds after the start.
    await sleep(6000);
    assert.equal(installed(game), null);
    assert.ok(alive(app.pid()));
    assert.equal(remembered(game).tried ?? null, null);
  });

  test('“Later” takes the word away until the app starts again', async () => {
    await s.click(await s.find('.banner.appupd .btn.ghost'));
    await until('the word to go', async () => !(await shows(s, '.banner.appupd')));
    await openSettings(s);
    assert.ok(await shows(s, '.appver .btns .btn:not(.ghost)'), 'it can still be installed from the settings');
    // On again, for the next start.
    await s.click(await s.find('.appver .tgl'));
    assert.equal(await s.run(`return document.querySelector('.appver .tgl').getAttribute('aria-checked')`), 'true');
    await closePanel(s);
  });

  test('it is installed without a question at the next start, when the game is silent', async () => {
    await app.stop();
    silentFor(game, session, 30);
    await start();
    await until('the new version to be installed', () => installed(game) === NEWER, 30000);
    assert.equal(await app.gone(), true, 'the app ended by itself, as it does for its installer');
    assert.deepEqual(remembered(game).tried, { version: NEWER, times: 1 });
  });

  test('with the game running it waits for the player’s click, and then installs', async () => {
    rmSync(join(game.data, 'updated.txt'));
    game.app(session, new Date(), 'Session mode: Regular');
    await start();
    await until('the app to say a new version is out', () => shows(s, '.banner.appupd .btn'), 20000);
    await sleep(5000);
    assert.equal(installed(game), null, 'nothing is installed by itself while the game writes to its log');
    await s.click(await s.find('.banner.appupd .btn:not(.ghost)')).catch(() => undefined);
    await until('the new version to be installed', () => installed(game) === NEWER, 30000);
    assert.equal(await app.gone(), true);
    assert.deepEqual(remembered(game).tried, { version: NEWER, times: 2 });
  });
});

describe('an install that does not take', () => {
  let game, app, s;
  const start = async () => {
    app = await startApp({ site, game, env: { ...UPDATING, TFB_UPDATE_FAILS: '1' } });
    s = app.session;
    await atSite(s, site);
  };
  const times = () => remembered(game).tried?.times ?? 0;

  before(() => {
    // The game has never run here: its Logs folder is empty.
    game = new Game();
  });
  after(async () => {
    await app?.gone(0);
    game?.remove();
  });

  test('is begun by itself at a start, and the app says that it failed', async () => {
    await start();
    await until('the install to be begun', () => times() === 1, 30000);
    await until('the intro', () => shows(s, '.onb'), 30000);
    await s.click(await s.find('.onb footer .btn.ghost'));
    await until('the app to say so', () => saysItFailed(s), 10000);
    assert.ok(alive(app.pid()), 'the app stays');
    await until('the app to offer it', () => shows(s, '.banner.appupd .btn'), 10000);
  });

  test('is begun once more at the next start, and after that never again by itself', async () => {
    await app.stop();
    await start();
    await until('the second install to be begun', () => times() === 2, 30000);
    await app.stop();
    await start();
    await until('the app to offer it', () => shows(s, '.banner.appupd .btn'), 20000);
    await sleep(6000);
    assert.equal(times(), 2, 'no third install by itself');
    assert.equal(installed(game), null);
  });

  test('the settings then say where to get it by hand, and the player can still try', async () => {
    await openSettings(s);
    assert.equal(await s.run(`return document.querySelector('.appver a.btn')?.href`), 'https://github.com/Nahoy93/TarkovFieldbook/releases');
    await picture(s, 'app-update-stuck');
    await s.click(await s.find('.appver .btns .btn:not(.ghost)'));
    await until('the third install, begun by the player', () => times() === 3, 15000);
    await until('the app to say so', () => saysItFailed(s), 10000);
    await closePanel(s);
  });
});

// The tests' program is built so, whether the repository has its key or not (run.mjs).
describe('a program built without the key its updates are signed with', () => {
  let game, app, s;
  before(async () => {
    game = new Game();
    app = await startApp({ site, game });
    s = app.session;
    await atSite(s, site);
    await until('the intro', () => shows(s, '.onb'), 30000);
    await s.click(await s.find('.onb footer .btn.ghost'));
  });
  after(async () => {
    await app?.stop();
    game?.remove();
  });

  test('asks nobody and installs nothing, whatever the page asks for', async () => {
    assert.deepEqual((await ask(s, 'hello')).update, { on: false, version: null, quiet: null, tried: 0 });
    assert.deepEqual(await ask(s, 'update', { act: 'look' }), { on: false, version: null, quiet: null, tried: 0 });
    assert.deepEqual(await ask(s, 'update', { act: 'check' }), { threw: 'off' });
    assert.deepEqual(await ask(s, 'update', { act: 'install' }), { threw: 'off' });
    assert.ok('threw' in (await ask(s, 'update', { act: 'download', url: 'https://example.invalid/setup.exe' })), 'the shell takes no address from a page');
    await sleep(5000);
    assert.equal(installed(game), null);
    assert.equal(remembered(game).newer ?? null, null);
  });

  test('the settings say so, and where new versions are', async () => {
    await openSettings(s);
    assert.equal(await shows(s, '.appver .tgl'), false);
    assert.equal(await s.run(`return document.querySelector('.appver a.btn')?.href`), 'https://github.com/Nahoy93/TarkovFieldbook/releases');
    assert.equal(await shows(s, '.banner.appupd'), false);
  });
});
