/**
 * The whole app in its shell, as a player uses it: the first start, following a pretend game's logs
 * and screenshots, and starting again. Nothing here talks to the bridge: the tests click what a
 * player clicks, let the pretend game write its files, and look at what the app shows and keeps.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { atSite, minimize, notices, picture, startApp } from './app.mjs';
import { Game } from './game.mjs';
import { BUILT, serveSite } from './site.mjs';
import { until } from './webdriver.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ago = (minutes) => new Date(Date.now() - minutes * 60_000);

/** Three quests of the built site's data, with the ids the game itself uses for them. */
function quests() {
  const ids = JSON.parse(readFileSync(join(BUILT, 'data', 'game-ids.json'), 'utf8')).tasks;
  const game = new Map(Object.entries(ids).map(([bsg, id]) => [id, bsg]));
  const known = JSON.parse(readFileSync(join(BUILT, 'data', 'pvp.json'), 'utf8')).tasks.filter((t) => game.has(t.id));
  assert.ok(known.length >= 4, 'the site’s data has quests the game’s ids are known for');
  return known.slice(0, 4).map((t) => ({ id: t.id, name: t.name, bsg: game.get(t.id) }));
}

/** What the app has saved of the player's progress. */
const saved = (s) => s.run(`return JSON.parse(localStorage.getItem('tarkovfieldbook') || '{"state":null}').state;`);
const shows = (s, css) => s.run('return !!document.querySelector(arguments[0]);', css);
const stored = (s, key) => s.run('return localStorage.getItem(arguments[0]);', key);
const toasts = (s) => s.run(`return [...document.querySelectorAll('.toast')].map((t) => t.textContent);`);

let site;
before(async () => {
  site = await serveSite();
});
after(() => site.close());

describe('the app in its shell, with a game to follow', () => {
  let game, app, s, session;
  const [history, finished, started, failed] = quests();
  const PROFILE = '5f0a1b2c3d4e5f6a7b8c9d0e';

  before(async () => {
    game = new Game();
    // The game has been on for ten minutes, and a quest was finished before the app started.
    session = game.session(ago(10));
    game.app(session, ago(10), 'Session mode: Regular');
    game.app(session, ago(9), `SelectProfile ProfileId:${PROFILE} AccountId:1234567`);
    game.quest(session, ago(5), history.bsg, 'finished');
    app = await startApp({ site, game });
    s = app.session;
    await atSite(s, site);
  });
  after(async () => {
    await app?.stop();
    game?.remove();
  });

  test('the first start shows the intro, and then offers once to follow the game it found', async () => {
    await until('the intro', () => shows(s, '.onb'), 30000);
    assert.equal(await shows(s, '.offer'), false, 'the offer waits for the intro');
    await s.click(await s.find('.onb footer .btn.ghost'));
    await until('the offer', () => shows(s, '.banner.offer'));
    assert.equal(await shows(s, '.livechip'), false, 'nothing is followed before the player says so');
    assert.equal(await stored(s, 'tarkovfieldbook.follow'), null);
    await picture(s, 'app-first-start');
  });

  test('one click follows the game: no folder to pick and nothing to allow', async () => {
    await s.click(await s.find('.banner.offer .btn:not(.ghost)'));
    await until('the app to follow the game', () => shows(s, '.livechip'));
    await until('the offer to go', async () => !(await shows(s, '.offer')));
    assert.equal(await stored(s, 'tarkovfieldbook.follow'), 'on');
    assert.equal(await stored(s, 'tarkovfieldbook.followShots'), 'on');
    assert.ok(await stored(s, 'tarkovfieldbook.desktopAsked'), 'the offer is made once');
    // What the log held already is only learned: the app marks what happens from now on.
    await sleep(1500);
    assert.deepEqual((await saved(s)).profiles.pvp.tasks, {});
    await picture(s, 'app-following');
  });

  test('a quest is marked the moment the game logs it', async () => {
    game.quest(session, new Date(), finished.bsg, 'finished');
    await until('the finished quest to be marked', async () => (await saved(s)).profiles.pvp.tasks[finished.id] === 'done', 8000);
    await until('the app to say so', async () => (await toasts(s)).some((text) => text.includes(finished.name)), 5000);
    await picture(s, 'app-quest-done');

    game.quest(session, new Date(), started.bsg, 'started');
    game.quest(session, new Date(), failed.bsg, 'failed');
    await until('the started and the failed quest', async () => {
      const p = (await saved(s)).profiles.pvp;
      return p.started[started.id] === true && p.tasks[failed.id] === 'failed';
    }, 8000);
    const p = (await saved(s)).profiles.pvp;
    assert.equal(p.tasks[history.id], undefined, 'the quest finished before the app followed is left to "Read the logs"');
    assert.deepEqual(Object.keys(p.tasks).sort(), [failed.id, finished.id].sort());
  });

  test('a screenshot taken in the raid puts the player on the map, and only its name is read', async () => {
    await s.run(`location.hash = '#/map/customs'`);
    await until('the map to say it follows the screenshots', () => shows(s, '.mechip'), 20000);
    assert.equal(await shows(s, '.mechip .medot.off'), true, 'no screenshot yet');
    assert.equal(await shows(s, '.leaflet-marker-pane .me'), false);

    // A picture that is not the game's, and then the game's own: an empty file, whose name says where the player stands.
    writeFileSync(join(game.shots, 'holiday.png'), 'not a picture of the game');
    game.shot(new Date(), [100, 1.5, 50]);
    await until('the player to show on the map', () => shows(s, '.leaflet-marker-pane .me'), 8000);
    assert.equal(await shows(s, '.mechip .medot:not(.off)'), true);
    await picture(s, 'app-position-on-map');
    await s.run(`location.hash = '#/'`);
  });

  test('the settings show the app’s own part: its version and the two folders it found', async () => {
    await s.click(await s.find('.rail button.nv:last-of-type'));
    await until('the settings', async () => (await s.run(`return document.querySelectorAll('.deskrow code').length`)) === 2);
    const paths = await s.run(`return [...document.querySelectorAll('.deskrow code')].map((c) => c.textContent);`);
    assert.deepEqual(paths, [game.logs, game.shots]);
    await s.run(`document.querySelector('.deskrow').scrollIntoView({ block: 'center' })`);
    await picture(s, 'app-settings');
  });

  test('the game starts again in another mode: its new session is followed from the top, in that mode', async () => {
    const next = game.session(new Date());
    game.app(next, new Date(), 'Session mode: Pve');
    game.app(next, new Date(), `SelectProfile ProfileId:${PROFILE.replace('5f', '6a')} AccountId:1234567`);
    game.quest(next, new Date(), history.bsg, 'finished');
    await until('the quest to be marked for PvE', async () => (await saved(s)).profiles.pve.tasks[history.id] === 'done', 8000);
    assert.equal((await saved(s)).profiles.pvp.tasks[history.id], undefined);
    session = next;
  });

  test('the next start follows the game again by itself, and keeps what was marked', async () => {
    await app.stop();
    app = await startApp({ site, game });
    s = app.session;
    await atSite(s, site);
    await until('the app to follow the game again', () => shows(s, '.livechip'), 30000);
    assert.equal(await shows(s, '.offer'), false);
    assert.equal(await shows(s, '.onb'), false);
    const before = await saved(s);
    assert.equal(before.profiles.pvp.tasks[finished.id], 'done');
    assert.equal(before.profiles.pve.tasks[history.id], 'done');

    game.quest(session, new Date(), started.bsg, 'finished');
    await until('a quest finished after the restart', async () => (await saved(s)).profiles.pve.tasks[started.id] === 'done', 8000);
  });
});

describe('a raid, as the app shows it', () => {
  let game, app, s, session;
  const [finished] = quests();

  before(async () => {
    game = new Game();
    session = game.session(ago(10));
    game.app(session, ago(10), 'Session mode: Pve');
    game.app(session, ago(9), 'SelectProfile ProfileId:5f0a1b2c3d4e5f6a7b8c9d0e AccountId:1234567');
    app = await startApp({ site, game });
    s = app.session;
    await atSite(s, site);
    await until('the intro', () => shows(s, '.onb'), 30000);
    await s.click(await s.find('.onb footer .btn.ghost'));
    await s.click(await until('the offer', () => s.find('.banner.offer .btn:not(.ghost)')));
    await until('the app to follow the game', () => shows(s, '.livechip'));
  });
  after(async () => {
    await app?.stop();
    game?.remove();
  });

  test('the top of the window says what the game does, and the raid’s map and game mode open by themselves', async () => {
    // The player looks at another map, in another game mode than the one played.
    await s.run(`location.hash = '#/map/woods'`);
    assert.equal((await saved(s)).settings.mode, 'pvp');

    game.raid(session, new Date(), 'loads', { scene: 'customs_preset' });
    await until('the app to say that a map loads', () => shows(s, '.livechip.raid.loading'), 8000);
    await until('the raid’s map to open', async () => (await s.url()).endsWith('#/map/customs'));
    assert.equal((await saved(s)).settings.mode, 'pve', 'the app is in the game mode of the game’s session');

    game.raid(session, new Date(), 'queued');
    await until('the queue', () => shows(s, '.livechip.raid.matching .clock'), 8000);
    game.raid(session, new Date(), 'found', { location: 'bigmap' });
    await until('the match', () => shows(s, '.livechip.raid.found'), 8000);
    game.raid(session, new Date(), 'countdown');
    await until('the countdown', () => shows(s, '.livechip.raid.countdown'), 8000);
    game.raid(session, new Date(), 'started');
    await until('the raid and its clock', () => shows(s, '.livechip.raid.raid .clock'), 8000);

    const clock = () => s.run(`return document.querySelector('.livechip.raid .clock').textContent`);
    const first = await clock();
    assert.match(first, /^0:0\d$/);
    await until('the clock to count', async () => (await clock()) !== first, 4000);
    await picture(s, 'app-in-raid');
  });

  test('a screenshot shows the player in the raid, and the end of the raid takes the position off the map', async () => {
    game.shot(new Date(), [100, 1.5, 50]);
    await until('the player on the map', () => shows(s, '.leaflet-marker-pane .me'), 8000);
    await picture(s, 'app-in-raid-position');

    game.raid(session, new Date(), 'over', { location: 'bigmap' });
    await until('the raid to be over', async () => !(await shows(s, '.livechip.raid')), 8000);
    await until('the position to leave the map', async () => !(await shows(s, '.leaflet-marker-pane .me')), 4000);
    assert.equal(await shows(s, '.livechip'), true, 'the game is still followed');
  });

  test('a place the app does not know is asked about once, and remembered', async () => {
    game.raid(session, new Date(), 'loads', { scene: 'new_place_preset' });
    game.raid(session, new Date(), 'found', { location: 'NewPlace', raidId: 'NEW001' });
    await until('the question', () => shows(s, '.raidask select'), 8000);
    await picture(s, 'app-unknown-map');
    await s.run(`const pick = document.querySelector('.raidask select'); pick.value = 'woods'; pick.dispatchEvent(new Event('change', { bubbles: true }));`);
    await until('the question to go', async () => !(await shows(s, '.raidask')));
    await until('the named map to open', async () => (await s.url()).endsWith('#/map/woods'));
    game.raid(session, new Date(), 'over', { location: 'NewPlace', raidId: 'NEW001' });
    await until('the raid to be over', async () => !(await shows(s, '.livechip.raid')), 8000);

    // The next raid there needs no question.
    game.raid(session, new Date(), 'found', { location: 'NewPlace', raidId: 'NEW002' });
    await until('the next raid', () => shows(s, '.livechip.raid.found'), 8000);
    assert.equal(await shows(s, '.raidask'), false);
    game.raid(session, new Date(), 'over', { location: 'NewPlace', raidId: 'NEW002' });
    await until('the raid to be over', async () => !(await shows(s, '.livechip.raid')), 8000);
  });

  test('with the game in front, the app tells of the game with notifications, and still marks quests', async () => {
    // Until now the app was in front, and told of the raids above in its own window only. (Where
    // the test's computer really gave the window the focus: Windows does not always, for a
    // program that another program started.)
    const inFront = await s.run(`return document.visibilityState === 'visible' && document.hasFocus()`);
    const had = notices(game).length;
    if (inFront) assert.equal(had, 0, 'nothing is told by a notification while the app is in front');
    // The app's window is out of sight, as while the game is played in front of it.
    minimize(app.pid());
    try {
      await until('the page to be out of sight', async () => (await s.run(`return document.visibilityState !== 'visible' || !document.hasFocus()`)) === true, 8000);
      game.raid(session, new Date(), 'loads', { scene: 'woods_preset' });
      game.raid(session, new Date(), 'queued');
      await sleep(1500);
      assert.equal(notices(game).length, had, 'a map that loads and a queue are not worth a notification');
      game.raid(session, new Date(), 'found', { location: 'Woods', raidId: 'XYZ789' });
      await until('the notification of the match', () => notices(game).length === had + 1, 10000);
      game.raid(session, new Date(), 'countdown');
      game.raid(session, new Date(), 'started');
      await until('the notification of the raid', () => notices(game).length === had + 2, 10000);
      game.quest(session, new Date(), finished.bsg, 'finished');
      await until('the notification of the quest', () => notices(game).length === had + 3, 10000);
      const told = notices(game).slice(had);
      assert.deepEqual(
        told.slice(0, 2).map((n) => n.body),
        ['Woods', 'Woods'],
      );
      assert.ok(told[2].title.includes(finished.name), told[2].title);
      assert.equal((await saved(s)).profiles.pve.tasks[finished.id], 'done');
    } finally {
      minimize(app.pid(), false);
    }
  });
});

describe('the app in its shell, with no game on the computer', () => {
  test('nothing is offered, and the settings say where the folder would be', async () => {
    const game = new Game();
    const app = await startApp({ site, game, env: { TFB_LOGS: '', TFB_SHOTS: '' } });
    try {
      const s = app.session;
      await atSite(s, site);
      await until('the intro', () => shows(s, '.onb'), 30000);
      await s.click(await s.find('.onb footer .btn.ghost'));
      await until('the app', () => shows(s, '.rail .nv'));
      await sleep(1000);
      assert.equal(await shows(s, '.offer'), false, 'no game was found, so there is nothing to offer');
      await s.click(await s.find('.rail button.nv:last-of-type'));
      await until('the settings', async () => (await s.run(`return document.querySelectorAll('.deskrow').length`)) === 2);
      assert.equal(await s.run(`return document.querySelectorAll('.deskrow code').length`), 0);
      await picture(s, 'app-no-game');
    } finally {
      await app.stop();
      game.remove();
    }
  });
});
