/**
 * Two players, each with the app in its shell, and a sync server on this computer that runs the real
 * server's code (sync.mjs): one shares with the other by a link, and the other sees their progress,
 * where they are in a raid, and what they write in the chat. Then the first player's second device
 * joins by their own link and shows where they are. The tests do what the players do: they click,
 * type and paste, and the pretend games write their logs and screenshots.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { atSite, behind, minimize, notices, picture, startApp } from './app.mjs';
import { Game } from './game.mjs';
import { cannotPress, press } from './keys.mjs';
import { BUILT, serveSite } from './site.mjs';
import { serveSync } from './sync.mjs';
import { until } from './webdriver.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ago = (minutes) => new Date(Date.now() - minutes * 60_000);
const ENTER = '\uE007';
const F8 = '\uE038';
const F9 = '\uE039';

/** A quest of the built site's data, with the id the game itself uses for it. */
function quest() {
  const ids = JSON.parse(readFileSync(join(BUILT, 'data', 'game-ids.json'), 'utf8')).tasks;
  const game = new Map(Object.entries(ids).map(([bsg, id]) => [id, bsg]));
  const known = JSON.parse(readFileSync(join(BUILT, 'data', 'pvp.json'), 'utf8')).tasks.find((t) => game.has(t.id));
  assert.ok(known, 'the site’s data has a quest the game’s id is known for');
  return { id: known.id, name: known.name, bsg: game.get(known.id) };
}

const shows = (s, css) => s.run('return !!document.querySelector(arguments[0]);', css);
const count = (s, css) => s.run('return document.querySelectorAll(arguments[0]).length;', css);
const texts = (s, css) => s.run('return [...document.querySelectorAll(arguments[0])].map((e) => e.textContent.trim());', css);
/** What the app has saved of the player's progress, and of their sharing. */
const saved = (s) => s.run(`return JSON.parse(localStorage.getItem('tarkovfieldbook') || '{"state":null}').state;`);
const sharing = (s) => s.run(`return JSON.parse(localStorage.getItem('tarkovfieldbook.sync') || '{"state":null}').state;`);

/** The parts of "Share and sync", in the order they stand: the player's own devices, the links for friends, the friends. */
const DEVICES = '#settings-panel > .sec:nth-child(2)';
const SHARES = '#settings-panel > .sec:nth-child(3)';
const FRIENDS = '#settings-panel > .sec:nth-child(4)';

/** Opens the settings at "Share and sync". */
async function openSharing(s) {
  if (!(await shows(s, '#settings-tab-sync'))) await s.click(await s.find('.rail button.nv:last-of-type'));
  await s.click(await until('the settings', () => s.find('#settings-tab-sync')));
  await until('Share and sync', () => shows(s, '#sync-name'));
}

/** Closes the panel that is open (the settings or the chat). */
async function closePanel(s) {
  await s.click(await s.find('.sheet > .hd .btn.ghost.ic'));
  await until('the panel to close', async () => !(await shows(s, '.sheet')));
}

/** Presses a "Copy link" button and gives the link: the test takes the clipboard's place. */
async function copied(s, button) {
  await s.run(`window.__copied = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } });`);
  await s.click(await until('the button that copies the link', () => s.find(button)));
  return until('the link to be copied', () => s.run('return window.__copied'));
}

/** Pastes a link in one part of "Share and sync" and presses Add: the app asks what to do with it. */
async function paste(s, part, link) {
  await s.type(await s.find(`${part} form.addrow input`), link);
  await s.click(await s.find(`${part} form.addrow .btn`));
  await until('the question about the link', () => shows(s, '.modal.lnkd'));
}

/** The chat as it shows: who wrote what, and whether each message is the player's own and has arrived. */
const chat = (s) =>
  s.run(`return [...document.querySelectorAll('.chatlist .cmsg')].map((m) => ({
    who: m.querySelector('.cmeta b').textContent, text: m.querySelector('p').textContent,
    mine: m.classList.contains('me'), there: !m.classList.contains('wait') && !m.classList.contains('bad') }));`);

/** The two rows for the player's own keys, as they show: the key, whether the app waits for one, and what became of it in the game. */
const ownKeys = (s) =>
  s.run(`return [...document.querySelectorAll('.chatset .keyrow')].map((row) => ({
    key: row.querySelector('kbd')?.textContent ?? null, waits: !!row.querySelector('[role="status"]'),
    state: row.querySelector('.keystate')?.className.replace('keystate ', '') ?? null }));`);

async function openChat(s) {
  if (!(await shows(s, '.chatlist'))) await s.click(await s.find('.chatbtn'));
  await until('the chat', () => shows(s, '.chatlist'));
}

/**
 * A player at their computer: the game has been on for ten minutes, and the app follows it. Two
 * players' apps run on this one computer, each with its own folders and its own memory.
 */
async function player(site, account) {
  const game = new Game();
  const session = game.session(ago(10));
  game.app(session, ago(10), 'Session mode: Regular');
  game.app(session, ago(9), `SelectProfile ProfileId:${account}f0a1b2c3d4e5f6a7b8c9d0e AccountId:${account}234567`);
  const app = await startApp({ site, game, env: { TFB_BESIDE: '1' } });
  const s = app.session;
  await atSite(s, site);
  await until('the intro', () => shows(s, '.onb'), 30000);
  await s.click(await s.find('.onb footer .btn.ghost'));
  await s.click(await until('the offer', () => s.find('.banner.offer .btn:not(.ghost)')));
  await until('the app to follow the game', () => shows(s, '.livechip'));
  return { game, session, app, s };
}

/** A device the player does not play on (a phone beside the screen): the app with no game to follow. */
async function device(site) {
  const game = new Game();
  const app = await startApp({ site, game, env: { TFB_BESIDE: '1', TFB_LOGS: '', TFB_SHOTS: '' } });
  const s = app.session;
  await atSite(s, site);
  await until('the intro', () => shows(s, '.onb'), 30000);
  await s.click(await s.find('.onb footer .btn.ghost'));
  await until('the app', () => shows(s, '.rail .nv'));
  return { game, app, s };
}

async function stop(who) {
  await who?.app?.stop().catch(() => undefined);
  who?.game?.remove();
}

/** The id in a link: what the server is asked for. */
const linkId = (link) => /#\/(?:friend|sync)\/([\w-]{22})\./.exec(link)[1];

describe('two players, each with the app', () => {
  let site, sync, anna, erik, phone;
  let annasLink, eriksLink;
  const done = quest();
  /** How many times a record was written, and when the last write of it came in what the server was asked. */
  const written = (id) => sync.asked.lastIndexOf(`PUT /v1/profiles/${id}`);
  const claimed = () => sync.asked.findLastIndex((line) => line.startsWith('PUT /v1/rooms/'));
  /**
   * Waits for the question to say that the friend was added. When it does not, the failure also says
   * what the question shows instead and whether it is shown at all, whether the app holds the friend
   * all the same, how the page is (in view, with a network) and what the server was asked last: "not
   * added" alone does not tell a press that did nothing from an answer that never came.
   */
  const added = async (s) => {
    try {
      await until('the friend to be added', () => shows(s, '.lnkd .note.ok'));
    } catch (error) {
      const seen = async (look) => JSON.stringify(await look().catch((unread) => `not read: ${unread.message}`));
      throw new Error(
        [
          error.message,
          `The question shows: ${await seen(() => texts(s, '.lnkd .lnkb > *'))}`,
          `The friends the app holds: ${await seen(async () => (await sharing(s)).friends.map((friend) => friend.name))}`,
          `The question is laid out as: ${await seen(() => s.run(`const question = document.querySelector('.lnkd'); return question ? getComputedStyle(question).display : 'not there';`))}`,
          `The page: ${await seen(() => s.run('return { shows: document.visibilityState, focus: document.hasFocus(), online: navigator.onLine };'))}`,
          `The server was asked last: ${sync.asked.slice(-8).join(', ')}`,
        ].join('\n'),
      );
    }
  };

  before(async () => {
    site = await serveSite();
    sync = await serveSync({ origins: [site.origin] });
    anna = await player(site, '5');
    erik = await player(site, '6');
  });
  after(async () => {
    await stop(phone);
    await stop(erik);
    await stop(anna);
    await sync?.close();
    await site?.close();
  });

  test('nothing is sent to the sync server before a player shares or turns sync on', async () => {
    // Anna finishes a quest while the app follows her game.
    anna.game.quest(anna.session, new Date(), done.bsg, 'finished');
    await until('the quest to be marked', async () => (await saved(anna.s)).profiles.pvp.tasks[done.id] === 'done', 8000);
    await sleep(3000);
    assert.deepEqual(sync.asked, []);
  });

  test('a player makes a link for a friend, and the friend who pastes it sees their progress', async () => {
    await openSharing(anna.s);
    await anna.s.type(await anna.s.find('#sync-name'), 'Anna');
    await anna.s.type(await anna.s.find(`${SHARES} form.addrow input`), 'Erik');
    await anna.s.click(await anna.s.find(`${SHARES} form.addrow .btn`));
    annasLink = await copied(anna.s, `${SHARES} .sharerow .lnktools .btn.sm:not(.ghost)`);
    assert.match(annasLink, new RegExp(`^${site.url}#/friend/[\\w-]{22}\\.[\\w-]{43}$`));
    await picture(anna.s, 'app-share-link');
    // Her chat room is made hers before its link goes into the share, and then the share is written with it.
    await until('the share to be written with the chat room', () => claimed() >= 0 && written(linkId(annasLink)) > claimed(), 20000);

    await openSharing(erik.s);
    await paste(erik.s, FRIENDS, annasLink);
    await erik.s.click(await erik.s.find('.lnkd .lnkb .btn.pri'));
    await added(erik.s);
    await picture(erik.s, 'app-friend-added');

    // Erik shares back: the app asks for the name Anna will see, and makes a link for her.
    await erik.s.type(await erik.s.find('.lnkd .lnkb .fld input'), 'Erik');
    await erik.s.click(await erik.s.find('.lnkd .lnkb .btn.pri'));
    eriksLink = await copied(erik.s, '.lnkd .lnktools .btn.sm:not(.ghost)');
    await erik.s.click(await erik.s.find('.lnkd .lnkb > .btns .btn.pri'));
    await until('the question to close', async () => !(await shows(erik.s, '.lnkd')));

    assert.deepEqual(await texts(erik.s, `${FRIENDS} .archive li b`), ['Anna']);
    const friend = (await sharing(erik.s)).friends[0];
    assert.equal(friend.data.profiles.pvp.tasks[done.id], 'done', 'Erik’s app knows the quest Anna finished');
    assert.equal(await count(erik.s, `${FRIENDS} .archive li small.warn`), 0);
    await erik.s.run(`document.querySelector(arguments[0]).scrollIntoView({ block: 'center' })`, `${FRIENDS} .archive`);
    await picture(erik.s, 'app-friend-progress');
    await closePanel(erik.s);

    // Anna adds Erik's link in turn (she shares with him already, so she is not asked to share back).
    await until('Erik’s share to be written with his chat room', () => claimed() > written(linkId(annasLink)) || written(linkId(eriksLink)) > claimed(), 20000);
    await until('Erik’s share', () => written(linkId(eriksLink)) >= 0, 20000);
    await sleep(2500);
    await paste(anna.s, FRIENDS, eriksLink);
    await anna.s.click(await anna.s.find('.lnkd .lnkb .btn.pri'));
    await added(anna.s);
    await anna.s.click(await anna.s.find('.lnkd .lnkb .btn.ghost'));
    assert.deepEqual(await texts(anna.s, `${FRIENDS} .archive li b`), ['Erik']);
    await closePanel(anna.s);
  });

  test('what the server keeps cannot be read: no name, no quest and no link’s key', async () => {
    const kept = sync.kept();
    assert.ok(kept.length > 200, 'the server keeps the shares');
    for (const secret of ['Anna', 'Erik', done.id, annasLink.split('.').at(-1), eriksLink.split('.').at(-1)]) assert.equal(kept.includes(secret), false, `the server keeps "${secret}" where it can be read`);
  });

  test('a friend in a raid shows on the map, and no longer when the raid is over', async () => {
    await erik.s.run(`location.hash = '#/map/customs'`);
    await until('Erik’s map', () => shows(erik.s, '.leaflet-container'), 20000);
    assert.equal(await shows(erik.s, '.leaflet-marker-pane .mate'), false);

    anna.game.raid(anna.session, new Date(), 'loads', { scene: 'customs_preset' });
    anna.game.raid(anna.session, new Date(), 'found', { location: 'bigmap' });
    anna.game.raid(anna.session, new Date(), 'started');
    await until('Anna’s app to show the raid', () => shows(anna.s, '.livechip.raid.raid'), 8000);
    // Anna has no map open: her app knows the raid's map from the game's log, and places the screenshot there.
    assert.equal((await anna.s.url()).includes('#/map'), false);
    anna.game.shot(new Date(), [100, 1.5, 50]);
    // Erik's app reads his friends every 20 seconds while his map is open.
    await until('Anna on Erik’s map', () => shows(erik.s, '.leaflet-marker-pane .mate'), 45000);
    await picture(erik.s, 'app-friend-on-map');

    anna.game.raid(anna.session, new Date(), 'over', { location: 'bigmap' });
    await until('Anna’s raid to be over', async () => !(await shows(anna.s, '.livechip.raid')), 8000);
    await until('Anna to leave Erik’s map', async () => !(await shows(erik.s, '.leaflet-marker-pane .mate')), 45000);
    assert.equal((await sharing(erik.s)).friends[0].data.pos, undefined, 'her share no longer says where she is');
  });

  test('they chat: a message is with the friend at once, and the answer comes back', async () => {
    await openChat(anna.s);
    await openChat(erik.s);
    for (const who of [anna, erik]) await until('the chat to be connected', async () => (await count(who.s, '.chatin textarea')) === 1 && !(await shows(who.s, '.chatnote.warn')), 20000);

    await anna.s.type(await anna.s.find('.chatin textarea'), `Shoreline next?${ENTER}`);
    await until('the message to reach Erik', async () => (await chat(erik.s)).length === 1, 10000);
    assert.deepEqual(await chat(erik.s), [{ who: 'Anna', text: 'Shoreline next?', mine: false, there: true }]);
    await until('Anna’s app to hear that it arrived', async () => (await chat(anna.s))[0]?.there === true, 10000);

    await erik.s.type(await erik.s.find('.chatin textarea'), 'Yes, ten minutes');
    await erik.s.click(await erik.s.find('.chatin .btn'));
    await until('the answer to reach Anna', async () => (await chat(anna.s)).length === 2, 10000);
    assert.deepEqual(
      (await chat(anna.s)).map((m) => [m.who, m.text, m.mine]),
      [
        [(await chat(anna.s))[0].who, 'Shoreline next?', true],
        ['Erik', 'Yes, ten minutes', false],
      ],
    );
    await picture(anna.s, 'app-chat');
    assert.equal(sync.kept().includes('Shoreline'), false, 'the server keeps the chat where it can be read');
  });

  test('a message that comes while the game is in front is told by a notification', async () => {
    await closePanel(erik.s);
    const before = notices(erik.game).length;
    minimize(erik.app.pid());
    try {
      await until('Erik’s app to be out of sight', async () => (await erik.s.run(`return document.visibilityState !== 'visible' || !document.hasFocus()`)) === true, 8000);
      await anna.s.type(await anna.s.find('.chatin textarea'), `Extract at the bridge${ENTER}`);
      await until('the notification', () => notices(erik.game).length === before + 1, 10000);
      const told = notices(erik.game).at(-1);
      assert.ok(told.title.includes('Anna'), told.title);
      assert.equal(told.body, 'Extract at the bridge');
    } finally {
      minimize(erik.app.pid(), false);
    }
    await until('Erik’s app to show again', async () => (await erik.s.run(`return document.visibilityState`)) === 'visible', 8000);
  });

  test('the Morse keys are the app’s while there is someone to chat with, and a key of the player’s own is taken too', async () => {
    await anna.s.run(`document.querySelector('.chatset').open = true; document.querySelector('.chatset').scrollIntoView({ block: 'end' });`);
    // Ctrl+Shift+1, 2 and 3: the system gave the app all three.
    await until('the three keys', async () => (await count(anna.s, '.chatset .keylist li .keystate.got')) === 3, 8000);

    // A key of her own for Morse code, and one to send with: the next key pressed is the one.
    const pick = async (row, key, name) => {
      const button = (await anna.s.findAll('.chatset .keyrow .btn.sm:not(.ghost)'))[row];
      await anna.s.click(button);
      await until('the app to wait for a key', async () => (await ownKeys(anna.s))[row].waits);
      await anna.s.type(button, key);
      await until(`${name} to be hers, and to work in the game`, async () => {
        const now = (await ownKeys(anna.s))[row];
        return now.key === name && now.state === 'got';
      }, 8000);
    };
    await pick(0, F8, 'F8');
    await pick(1, F9, 'F9');
    await anna.s.run(`document.querySelector('.chatset').scrollIntoView({ block: 'end' })`);
    await picture(anna.s, 'app-chat-keys');
  });

  test(
    'keyed with another program in front, the message goes to the friend: a short press is a dot, a long one a dash',
    { skip: cannotPress() },
    async () => {
      await openChat(erik.s);
      const had = (await chat(erik.s)).length;
      // Anna's app is behind, as it is with the game in front of it.
      const back = behind(anna.app.pid(), erik.app.pid());
      try {
        await until('Anna’s app to be behind', async () => (await anna.s.run('return document.hasFocus()')) === false, 8000);

        // A: a dot and a dash on her own key (a tenth of a second is a dot at the speed the app starts with), then her send key.
        press([['key', 'F8'], ['sleep', 50], ['down', 'F8'], ['sleep', 450], ['up', 'F8'], ['sleep', 150], ['key', 'F9']]);
        await until('the keyed letter to reach Erik', async () => (await chat(erik.s)).length === had + 1, 10000);
        assert.deepEqual((await chat(erik.s)).at(-1), { who: 'Anna', text: 'A', mine: false, there: true });

        // N: a dash and a dot on the keys every player has (Ctrl+Shift+2, then 1), and Ctrl+Shift+3 sends.
        press([['key', 'ctrl+shift+2'], ['sleep', 50], ['key', 'ctrl+shift+1'], ['sleep', 150], ['key', 'ctrl+shift+3']]);
        await until('the second letter to reach Erik', async () => (await chat(erik.s)).length === had + 2, 10000);
        assert.equal((await chat(erik.s)).at(-1).text, 'N');
      } finally {
        if (process.platform === 'win32') back();
      }
    },
  );

  test('the player’s second device joins by their own link, gets their progress and shows where they are', async () => {
    await stop(erik);
    erik = null;
    await closePanel(anna.s);

    // Anna turns sync on and takes the link for her other device.
    await openSharing(anna.s);
    await anna.s.click(await anna.s.find(`${DEVICES} .btn.pri`));
    await anna.s.click(await until('"Add a device"', () => anna.s.find(`${DEVICES} .btns .btn:not(.ghost)`)));
    const own = await copied(anna.s, `${DEVICES} .addev .lnktools .btn.sm:not(.ghost)`);
    assert.match(own, new RegExp(`^${site.url}#/sync/[\\w-]{22}\\.[\\w-]{22,64}\\.[\\w-]{43}$`));
    await picture(anna.s, 'app-own-device-link');
    await until('her own record to be written', () => written(linkId(own)) >= 0, 20000);
    await closePanel(anna.s);

    phone = await device(site);
    await openSharing(phone.s);
    await paste(phone.s, DEVICES, own);
    await phone.s.click(await phone.s.find('.lnkd .lnkb .btn.pri'));
    await until('the device to join', async () => (await sharing(phone.s)).me?.id === linkId(own), 15000);
    await until('the question to close', async () => !(await shows(phone.s, '.lnkd')));
    assert.equal((await saved(phone.s)).profiles.pvp.tasks[done.id], 'done', 'the device has the progress of the computer');
    assert.deepEqual(await texts(phone.s, `${FRIENDS} .archive li b`), ['Erik'], 'and its friends');
    await closePanel(phone.s);

    // The phone has another map open when Anna's raid starts.
    await phone.s.run(`location.hash = '#/map/woods'`);
    await until('the phone’s map', () => shows(phone.s, '.leaflet-container, .noplan'), 20000);
    anna.game.raid(anna.session, new Date(), 'loads', { scene: 'customs_preset' });
    anna.game.raid(anna.session, new Date(), 'found', { location: 'bigmap', raidId: 'DEF456' });
    anna.game.raid(anna.session, new Date(), 'started');
    await until('Anna’s app to show the raid', () => shows(anna.s, '.livechip.raid.raid'), 8000);
    anna.game.shot(new Date(), [100, 1.5, 50], 1);

    // The phone looks for a position every half minute, and every five seconds once there is one.
    await phone.s.click(await until('the phone to say where she is, with a way there', () => phone.s.find('.mechip a'), 45000));
    await until('the raid’s map on the phone', async () => (await phone.s.url()).endsWith('#/map/customs'));
    await until('Anna on the phone’s map', () => shows(phone.s, '.leaflet-marker-pane .me'), 15000);
    await picture(phone.s, 'app-own-device');

    anna.game.raid(anna.session, new Date(), 'over', { location: 'bigmap', raidId: 'DEF456' });
    await until('Anna to leave the phone’s map', async () => !(await shows(phone.s, '.leaflet-marker-pane .me')), 20000);
  });
});
