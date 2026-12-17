/**
 * Old screenshots tidied away, in the real app: the player chooses a number of days in the
 * settings, the app says how many screenshots that is before any goes, and they go to the system's
 * recycle bin. Everything else in the folder stays, and so does every screenshot until the player
 * has chosen.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { atSite, picture, startApp } from './app.mjs';
import { Game } from './game.mjs';
import { serveSite } from './site.mjs';
import { until } from './webdriver.mjs';

const WINDOWS = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60_000);
const shows = (s, css) => s.run('return !!document.querySelector(arguments[0]);', css);
const prefs = (s) => s.run(`return JSON.parse(localStorage.getItem('tarkovfieldbook.desktop') || '{"state":{}}').state;`);

/** The names in the system's recycle bin (on Linux the test gives the app a bin of its own). */
function recycled(game) {
  if (WINDOWS) {
    const script = `(New-Object -ComObject Shell.Application).NameSpace(10).Items() | ForEach-Object { $_.Name }`;
    return execFileSync('powershell', ['-NoProfile', '-Command', script]).toString().split(/\r?\n/).filter(Boolean);
  }
  const bin = join(game.root, 'xdg', 'Trash', 'files');
  return existsSync(bin) ? readdirSync(bin) : [];
}

/** Opens the settings at the part about old screenshots. */
async function openSettings(s) {
  await s.click(await s.find('.rail button.nv:last-of-type'));
  await until('the settings', () => shows(s, '.tidyrow select'));
  await s.run(`document.querySelector('.tidyrow').scrollIntoView({ block: 'center' })`);
}

/** Chooses a number of days as a player does: the list's entry is clicked. */
const choose = async (s, days) => s.click(await s.find(`.tidyrow select option[value="${days}"]`));

let site;
before(async () => {
  site = await serveSite();
});
after(() => site.close());

describe('old screenshots, tidied away by the app', () => {
  let game, app, s;
  let oldest, old, recent;
  const start = async () => {
    // The recycle bin of a Linux desktop is a folder: the app is given one inside the test's own.
    app = await startApp({ site, game, env: { XDG_DATA_HOME: join(game.root, 'xdg') } });
    s = app.session;
    await atSite(s, site);
  };

  before(async () => {
    game = new Game();
    const session = game.session(daysAgo(0));
    game.app(session, daysAgo(0), 'Session mode: Regular');
    oldest = game.shot(daysAgo(40), [100, 1.5, 50]);
    old = game.shot(daysAgo(20), [120, 1.5, 60]);
    recent = game.shot(daysAgo(2), [140, 1.5, 70]);
    // A picture of the player's own in the same folder, older than all of them.
    writeFileSync(join(game.shots, 'holiday.png'), 'not the game’s');
    utimesSync(join(game.shots, 'holiday.png'), daysAgo(300), daysAgo(300));
    await start();
    await until('the intro', () => shows(s, '.onb'), 30000);
    await s.click(await s.find('.onb footer .btn.ghost'));
    await until('the offer', () => shows(s, '.banner.offer'));
    await s.click(await s.find('.banner.offer .btn.ghost'));
  });
  after(async () => {
    await app?.stop();
    game?.remove();
  });

  test('nothing is tidied until the player chooses a number of days', async () => {
    await sleep(1500);
    assert.deepEqual(readdirSync(game.shots).sort(), [oldest, old, recent, 'holiday.png'].sort());
    assert.equal((await prefs(s)).tidyDays ?? 0, 0);
    await openSettings(s);
    assert.equal(await s.run(`return document.querySelector('.tidyrow select').value`), '0');
  });

  test('the app says how many screenshots are that old, and moves none before a yes', async () => {
    await choose(s, 14);
    await until('the question', () => shows(s, '.tidyask'));
    const question = await s.run(`return document.querySelector('.tidyask span').textContent`);
    assert.match(question, /^2 /, question);
    await picture(s, 'app-old-screenshots');
    assert.equal(readdirSync(game.shots).length, 4, 'counting moves nothing');
    assert.equal((await prefs(s)).tidyDays ?? 0, 0, 'and nothing is turned on yet');

    // No: everything stays, and it stays off.
    await s.click(await s.find('.tidyask .btn.ghost'));
    await until('the question to go', async () => !(await shows(s, '.tidyask')));
    assert.equal(await s.run(`return document.querySelector('.tidyrow select').value`), '0');
    assert.equal(readdirSync(game.shots).length, 4);
  });

  test('on a yes the old screenshots go to the recycle bin, and nothing else does', async () => {
    await choose(s, 14);
    await until('the question', () => shows(s, '.tidyask'));
    await s.click(await s.find('.tidyask .btn:not(.ghost)'));
    await until('the old screenshots to be gone', () => !existsSync(join(game.shots, oldest)) && !existsSync(join(game.shots, old)), 15000);
    assert.deepEqual(readdirSync(game.shots).sort(), [recent, 'holiday.png'].sort());
    assert.equal((await prefs(s)).tidyDays, 14);
    await until('the app to say so', async () => (await s.run(`return [...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|')`)).includes('2 '), 5000);
    // In the recycle bin, not deleted: the player can get them back.
    const bin = recycled(game);
    for (const name of [oldest, old]) assert.ok(bin.some((item) => item.startsWith(name.slice(0, 17))), `${name} is in the recycle bin: ${bin.join(' | ')}`);
  });

  test('from then on the app tidies by itself when it starts', async () => {
    await app.stop();
    const later = game.shot(daysAgo(30), [160, 1.5, 80], 1);
    await start();
    await until('the screenshot that got old to be gone', () => !existsSync(join(game.shots, later)), 20000);
    assert.deepEqual(readdirSync(game.shots).sort(), [recent, 'holiday.png'].sort());
  });
});
