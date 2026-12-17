/**
 * The shell by itself: the window, where it may go, and the bridge as the site will use it. The
 * site here is the real app, but these tests talk to the bridge directly from its page.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { alive, ask, atSite, listen, opened, picture, startApp, told } from './app.mjs';
import { Game, head } from './game.mjs';
import { serveSite } from './site.mjs';
import { until } from './webdriver.mjs';

const MORNING = new Date(2026, 11, 17, 9, 5, 22);
const EVENING = new Date(2026, 11, 17, 18, 3, 22);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let site;
before(async () => {
  site = await serveSite();
});
after(() => site.close());

describe('the window and the bridge', () => {
  let game, app, s, morning, evening;

  before(async () => {
    game = new Game();
    morning = game.session(MORNING);
    evening = game.session(EVENING);
    game.app(morning, MORNING, 'Session mode: Regular');
    game.app(evening, EVENING, 'Session mode: Pve');
    game.shot(EVENING, [-124.5, 1.2, 33.9]);
    writeFileSync(join(game.shots, 'holiday.png'), '');
    app = await startApp({ site, game });
    s = app.session;
    await atSite(s, site);
  });
  after(async () => {
    await app?.stop();
    game?.remove();
  });

  test('the start page hands over to the site', async () => {
    assert.equal(await s.title(), 'TarkovFieldbook');
    assert.equal(await s.url(), site.url);
    await picture(s, 'shell-site');
  });

  test('hello says what the shell is and where the game is, and the shell remembers that the site loaded', async () => {
    const hello = await ask(s, 'hello');
    assert.equal(hello.api, 1);
    assert.match(hello.version, /^\d+\.\d+\.\d+$/);
    assert.equal(hello.os, process.platform === 'win32' ? 'windows' : 'linux');
    assert.deepEqual(hello.logs, { path: game.logs, name: 'Logs', chosen: false, there: true, sessions: 2 });
    assert.deepEqual(hello.shots, { path: game.shots, name: 'Screenshots', chosen: false, there: true, sessions: null });
    assert.deepEqual(hello.keys, { on: false, got: [], busy: [], refused: [] });
    assert.equal(JSON.parse(readFileSync(join(game.data, 'settings.json'), 'utf8')).seen, true);
  });

  test('sessions come in the order they were played, though the game writes 9 o’clock without a zero', async () => {
    const sessions = await ask(s, 'list', { what: 'sessions' });
    assert.deepEqual(sessions.names, [morning, evening]);
    assert.equal(sessions.same, false);
    const again = await ask(s, 'list', { what: 'sessions', stamp: sessions.stamp });
    assert.deepEqual(again, { stamp: sessions.stamp, same: true, names: [], files: [] });
  });

  test('a log is read in whole lines from where the last read stopped', async () => {
    const files = await ask(s, 'list', { what: 'logs', session: evening });
    assert.equal(files.files.length, 1);
    const { name, size } = files.files[0];
    assert.match(name, / application_000\.log$/);
    const first = await ask(s, 'read', { session: evening, file: name, from: 0 });
    assert.equal(first.lines, `${head(EVENING, 'application')}Session mode: Pve\r\n`);
    assert.deepEqual([first.next, first.size, first.more, first.reset, first.rest], [size, size, false, false, '']);

    // The game is in the middle of writing a line: the finished one comes, the unfinished one waits.
    const later = new Date(EVENING.getTime() + 60_000);
    game.app(evening, later, 'scene preset path:maps/woods_preset.bundle');
    game.write(evening, 'application', `${head(later, 'application')}Locat`);
    const second = await ask(s, 'read', { session: evening, file: name, from: first.next });
    assert.equal(second.lines, `${head(later, 'application')}scene preset path:maps/woods_preset.bundle\r\n`);
    assert.equal(second.rest, `${head(later, 'application')}Locat`);
    game.write(evening, 'application', 'ionLoaded:1.5 real:2.5\r\n');
    const third = await ask(s, 'read', { session: evening, file: name, from: second.next });
    assert.equal(third.lines, `${head(later, 'application')}LocationLoaded:1.5 real:2.5\r\n`);
    assert.equal(third.rest, '');
  });

  test('only screenshots with a position are named, never another picture in the folder', async () => {
    const shots = await ask(s, 'list', { what: 'shots' });
    assert.equal(shots.names.length, 1);
    assert.match(shots.names[0], /^2026-12-17\[18-03\]_-124\.5, 1\.2, 33\.9_/);
  });

  test('names that would leave the Logs folder are refused, and so is a file that is not a log', async () => {
    const refused = async (args, why) => assert.deepEqual(await ask(s, 'read', args), { threw: why }, JSON.stringify(args));
    const file = `${evening.slice(4)} application_000.log`;
    await refused({ session: '..', file, from: 0 }, 'bad-name');
    await refused({ session: `${evening}/..`, file, from: 0 }, 'bad-name');
    await refused({ session: 'C:\\Windows', file: 'win.log', from: 0 }, 'bad-name');
    await refused({ session: evening, file: '../../../secret.log', from: 0 }, 'bad-name');
    await refused({ session: evening, file: 'settings.json', from: 0 }, 'bad-name');
    await refused({ session: evening, file: 'missing.log', from: 0 }, 'not-found');
    await refused({ session: 'log_2020.01.01_1-00-00_0.1', file, from: 0 }, 'not-found');
    assert.deepEqual(await ask(s, 'list', { what: 'logs', session: '../..' }), { threw: 'bad-name' });
  });

  test('the shell tells the page when a log grows or a screenshot comes, and stops when asked', async () => {
    await listen(s);
    assert.equal(await ask(s, 'watch', { logs: true, shots: true }), null);
    // The first look tells both, so a page that just started reads once.
    await until('the first look', async () => (await told(s)).length >= 2);
    assert.deepEqual((await told(s)).map((e) => e.t).sort(), ['logs', 'shots']);

    await listen(s);
    game.app(evening, new Date(EVENING.getTime() + 120_000), 'GameStarting');
    await until('the log to be seen growing', async () => (await told(s)).some((e) => e.t === 'logs'), 5000);
    assert.deepEqual(await told(s), [{ t: 'logs' }]);

    await listen(s);
    game.shot(new Date(EVENING.getTime() + 180_000), [10.25, 2.5, -40.75], 1);
    await until('the screenshot to be seen', async () => (await told(s)).some((e) => e.t === 'shots'), 5000);
    assert.deepEqual(await told(s), [{ t: 'shots' }]);

    await listen(s);
    writeFileSync(join(game.shots, 'another picture.png'), '');
    await sleep(2500);
    assert.deepEqual(await told(s), [], 'a picture without a position is nobody’s business');

    assert.equal(await ask(s, 'watch', { logs: false, shots: false }), null);
    await sleep(1200);
    await listen(s);
    game.app(evening, new Date(EVENING.getTime() + 240_000), 'GameStarted');
    await sleep(2500);
    assert.deepEqual(await told(s), [], 'with the watch off the shell looks in no folder');
  });

  test('a page gets only the bridge: nothing of the start page’s, no plugin’s commands and none of Tauri’s own', async () => {
    const raw = (command, args) => s.wait('return await window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1]);', command, args ?? {});
    assert.equal((await raw('bridge_hello')).api, 1);
    for (const [command, args] of [
      ['start_info'],
      ['plugin:notification|notify', { options: { title: 'x' } }],
      ['plugin:notification|is_permission_granted'],
      ['plugin:global-shortcut|register', { shortcuts: ['KeyA'], handler: 0 }],
      ['plugin:window-state|save_window_state', { flags: 1 }],
      ['plugin:app|version'],
      ['plugin:window|close', { label: 'main' }],
      ['plugin:webview|internal_toggle_devtools'],
      ['plugin:path|resolve_directory', { directory: 1 }],
      ['plugin:event|listen', { event: 'x', target: { kind: 'Any' }, handler: 0 }],
      ['bridge_nothing'],
    ]) {
      const answer = await raw(command, args);
      assert.ok(answer && typeof answer.threw === 'string', `${command} must be refused, got ${JSON.stringify(answer)}`);
    }
    // The site's own handle asks only for bridge_ commands.
    assert.ok((await ask(s, 'start_info')).threw);
  });

  test('any other web address opens in the player’s browser, and the window stays on the site', async () => {
    // No test goes out on the network: the "other sites" are other addresses of this computer.
    const port = new URL(site.origin).port;
    const outside = 'http://127.0.0.2:8080/wiki?x=1';
    const sameServerOtherName = `http://localhost:${port}/TarkovFieldbook/`;
    const elsewhere = `${site.origin}/elsewhere/`;
    await s.run(`location.assign(arguments[0])`, outside);
    await until('the address to be handed to the browser', () => opened(game).includes(outside));
    // A link that asks for a new window, clicked as a player clicks it.
    await s.run(
      `const a = document.createElement('a'); a.id = 'e2e-out'; a.href = arguments[0]; a.target = '_blank'; a.rel = 'noreferrer';
      a.textContent = 'out'; a.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;padding:20px;background:#fff'; document.body.append(a);`,
      sameServerOtherName,
    );
    await s.click(await s.find('#e2e-out'));
    await until('the new window to be handed to the browser', () => opened(game).includes(sameServerOtherName));
    await s.run(`document.getElementById('e2e-out').remove()`);
    // Another page of the same web server is not the app either.
    await s.run(`location.assign(arguments[0])`, elsewhere);
    await until('the other page to be handed to the browser', () => opened(game).includes(elsewhere));
    // What is not a web address goes nowhere at all.
    await s.run(`location.assign('file:///etc/passwd')`).catch(() => undefined);
    await s.run(`location.assign('steam://run/3932890')`).catch(() => undefined);
    await sleep(500);
    assert.equal(await s.url(), site.url);
    assert.deepEqual(opened(game), [outside, sameServerOtherName, elsewhere]);
    assert.equal((await ask(s, 'hello')).api, 1, 'the page is still the site and still has the bridge');
  });

  test('the player can choose another folder, and go back to the one that was found', async () => {
    assert.equal(await ask(s, 'pick', { kind: 'logs' }), null, 'closing the picker changes nothing');
    assert.equal((await ask(s, 'find', { kind: 'logs', forget: false })).chosen, false);
  });

  test('a notification needs a title, and a page cannot flood the screen with them', async () => {
    assert.deepEqual(await ask(s, 'notify', { title: '  ' }), { threw: 'bad-name' });
    const answers = [];
    for (let i = 0; i < 14; i++) answers.push(await ask(s, 'notify', { title: `Test ${i}`, body: 'From the end-to-end tests' }));
    assert.deepEqual(answers.slice(0, 12), Array(12).fill(null));
    assert.deepEqual(answers.slice(12), [{ threw: 'too-many' }, { threw: 'too-many' }]);
  });
});

describe('choosing folders', () => {
  test('the picker’s folder is used and remembered: the game’s folder means its Logs folder', async () => {
    const game = new Game();
    const other = new Game();
    other.session(MORNING);
    const gameFolder = join(other.logs, '..');
    const app = await startApp({ site, game, env: { TFB_LOGS: '', TFB_PICK: gameFolder } });
    try {
      const s = app.session;
      await atSite(s, site);
      const hello = await ask(s, 'hello');
      assert.deepEqual(hello.logs, { path: null, name: null, chosen: false, there: false, sessions: null }, 'no game was found');
      assert.deepEqual(await ask(s, 'list', { what: 'sessions' }), { threw: 'no-folder' });

      const picked = await ask(s, 'pick', { kind: 'logs' });
      assert.deepEqual(picked, { path: other.logs, name: 'Logs', chosen: true, there: true, sessions: 1 });
      assert.equal((await ask(s, 'list', { what: 'sessions' })).names.length, 1);
      assert.equal(JSON.parse(readFileSync(join(game.data, 'settings.json'), 'utf8')).logs, other.logs);

      const forgotten = await ask(s, 'find', { kind: 'logs', forget: true });
      assert.equal(forgotten.path, null);
      assert.equal(JSON.parse(readFileSync(join(game.data, 'settings.json'), 'utf8')).logs, null);
    } finally {
      await app.stop();
      game.remove();
      other.remove();
    }
  });
});

describe('without a network', () => {
  test('the first start waits for the network, and later starts do not need it', async () => {
    const game = new Game();
    site.online(false);
    let app = await startApp({ site, game });
    try {
      let s = app.session;
      await until('the start page to say it needs the network', async () => (await s.run(`return !document.getElementById('offline')?.hidden`)) === true, 20000);
      assert.match(await s.url(), /^(tauri:\/\/localhost|https?:\/\/tauri\.localhost)\//);
      assert.equal(await s.title(), 'TarkovFieldbook');
      assert.ok((await s.wait('return await window.__TAURI_INTERNALS__.invoke("bridge_hello");')).threw, 'the start page has no bridge');
      assert.ok((await s.wait('return await window.__TAURI_INTERNALS__.invoke("start_info");')).site === site.url);
      await picture(s, 'shell-first-start-offline');
      assert.equal(existsSync(join(game.data, 'settings.json')), false);

      // The network comes back: the page goes on by itself.
      site.online(true);
      await atSite(s, site);
      await ask(s, 'hello');
      // One visit is enough: the site's service worker saves the app, and the game data it was shown with.
      await until(
        'the site to save its copy',
        async () =>
          (await s.wait(
            `if (!(await navigator.serviceWorker?.getRegistration())?.active) return false;
            const data = await (await caches.open('tfb-data')).keys();
            return ['pvp.json', 'maps.json'].every((file) => data.some((r) => new URL(r.url).pathname.endsWith('/data/' + file)));`,
          )) === true,
        30000,
      );
      await app.stop();

      // The next start, with no network: straight to the site, from its saved copy.
      site.online(false);
      app = await startApp({ site, game });
      s = app.session;
      await atSite(s, site);
      await until('the app to show from its saved copy', () => s.run(`return !!document.querySelector('.rail .nv')`), 30000);
      assert.equal(await s.run(`return !!document.querySelector('.boot-wrap')`), false, 'the app shows, not a message that the data could not be loaded');
      assert.equal((await ask(s, 'hello')).api, 1);
      await picture(s, 'shell-later-start-offline');
    } finally {
      site.online(true);
      await app.stop();
      game.remove();
    }
  });
});

/** Whether the test display has a window manager, which is what closes a window when the player asks. */
const windowManager = () => process.platform !== 'linux' || spawnSync('xdotool', ['get_num_desktops'], { stdio: 'ignore' }).status === 0;

/** Closes the program's window as a player does: Alt+F4, or the window's own close message on Windows. */
function closeWindow(pid) {
  if (process.platform === 'win32') {
    execFileSync('powershell', ['-NoProfile', '-Command', `[void](Get-Process -Id ${pid}).CloseMainWindow()`], { stdio: 'ignore' });
    return;
  }
  const windows = execFileSync('xdotool', ['search', '--onlyvisible', '--name', '^TarkovFieldbook$']).toString().trim().split('\n');
  execFileSync('xdotool', ['windowactivate', '--sync', windows.at(-1)], { stdio: 'ignore' });
  execFileSync('xdotool', ['key', 'alt+F4'], { stdio: 'ignore' });
}

describe('closing the window', { skip: !windowManager() && 'the test display has no window manager to close a window with (openbox)' }, () => {
  test('the program ends with its window, also while it watches the folders and holds the keys', async () => {
    const game = new Game();
    game.session(EVENING);
    const app = await startApp({ site, game });
    try {
      const s = app.session;
      await atSite(s, site);
      assert.equal(await ask(s, 'watch', { logs: true, shots: true }), null);
      assert.deepEqual((await ask(s, 'keys', { want: { on: true, morse: 'F8' } })).got, ['dot', 'dash', 'send', 'morse']);
      const pid = app.pid();
      assert.ok(alive(pid), 'the program runs');
      closeWindow(pid);
      // Nothing is left behind: no program in the background that holds the keys or looks in the folders.
      await until('the program to end', () => !alive(pid), 8000);
    } finally {
      await app.stop();
      game.remove();
    }
  });
});

describe('the Morse keys', { skip: process.platform !== 'linux' && 'pressing keys in a test is set up for Linux only (xdotool)' }, () => {
  const key = (...args) => execFileSync('xdotool', args, { stdio: 'ignore' });

  test('the keys are heard while another program could have the focus, with the time of each', async () => {
    const game = new Game();
    const app = await startApp({ site, game });
    try {
      const s = app.session;
      await atSite(s, site);
      const report = await ask(s, 'keys', { want: { on: true, morse: 'F8', send: 'KeyK' } });
      assert.deepEqual(report, { on: true, got: ['dot', 'dash', 'send', 'morse'], busy: [], refused: ['own-send'] });
      assert.deepEqual((await ask(s, 'hello')).keys, report);

      await listen(s);
      key('key', 'ctrl+shift+1');
      key('key', 'ctrl+shift+2');
      key('key', 'ctrl+shift+3');
      await until('the three keys', async () => (await told(s)).length >= 3);
      const three = await told(s);
      assert.deepEqual(
        three.map((e) => [e.t, e.id, e.down]),
        [
          ['key', 'dot', true],
          ['key', 'dash', true],
          ['key', 'send', true],
        ],
      );
      assert.ok(three[0].at < three[1].at && three[1].at < three[2].at);

      // The held key: a press and a release, 300 ms apart by the shell's own clock.
      await listen(s);
      key('keydown', 'F8');
      await sleep(300);
      key('keyup', 'F8');
      await until('the press and the release', async () => (await told(s)).length >= 2);
      const [down, up] = await told(s);
      assert.deepEqual([down.id, down.down, up.id, up.down], ['morse', true, 'morse', false]);
      assert.ok(up.at - down.at > 250 && up.at - down.at < 600, `held ${up.at - down.at} ms`);

      // Off: the keys are given back.
      assert.deepEqual(await ask(s, 'keys', { want: { on: false } }), { on: false, got: [], busy: [], refused: [] });
      await listen(s);
      key('key', 'ctrl+shift+1');
      key('key', 'F8');
      await sleep(700);
      assert.deepEqual(await told(s), []);
    } finally {
      await app.stop();
      game.remove();
    }
  });
});
