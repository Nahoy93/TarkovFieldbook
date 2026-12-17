/**
 * Starts the real app for a test: the shell built for the end-to-end tests (cargo feature `e2e`),
 * driven over WebDriver by tauri-driver, with a pretend game's folders and the local test site.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from './site.mjs';
import { Session, until } from './webdriver.mjs';
import { powershell, USER32 } from './windows.mjs';

const WINDOWS = process.platform === 'win32';
export const BINARY = join(REPO, 'desktop', 'target', 'debug', WINDOWS ? 'tarkovfieldbook.exe' : 'tarkovfieldbook');
/** Where the tests' pictures go. */
export const PICTURES = join(REPO, 'desktop', 'target', 'e2e-pictures');

let port = 4700;

/**
 * Starts the app. `game` gives the folders; `site` the test site; `env` anything else the shell
 * should be told (TFB_PICK, TFB_BESIDE for a program that runs beside another, or TFB_UPDATE for
 * a newer version of the program to pretend is out). Returns the WebDriver session and `stop`.
 */
export async function startApp({ site, game, env = {} }) {
  const mine = (port += 2);
  const args = ['--port', String(mine), '--native-port', String(mine + 1)];
  if (process.env.TFB_NATIVE_DRIVER) args.push('--native-driver', process.env.TFB_NATIVE_DRIVER);
  const output = [];
  const driver = spawn('tauri-driver', args, {
    env: { ...process.env, TFB_SITE: site.url, TFB_DATA: game.data, TFB_LOGS: game.logs, TFB_SHOTS: game.shots, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  driver.stdout.on('data', (d) => output.push(String(d)));
  driver.stderr.on('data', (d) => output.push(String(d)));
  const base = `http://127.0.0.1:${mine}`;
  try {
    await until('the driver to listen', async () => (await fetch(`${base}/status`)).ok, 20000);
    const session = await Session.start(base, { 'tauri:options': { application: BINARY }, browserName: 'wry' });
    return {
      session,
      /** The program's process id (a test build writes it down as it starts). */
      pid: () => running(game),
      stop: async () => {
        const pid = running(game);
        await session.end();
        // The driver closes the program when its session ends, a moment after it says so: stopped
        // before that, the driver would leave the program running.
        await ended(pid);
        driver.kill();
      },
      /**
       * For a program that is to end by itself (it installs a new version of itself): waits for
       * that, and says whether it did. Either way nothing of it is left running.
       */
      gone: async (patience = 15000) => {
        const byItself = await ended(running(game), patience);
        await session.end();
        driver.kill();
        return byItself;
      },
    };
  } catch (error) {
    driver.kill();
    throw new Error(`${error.message}\n${output.join('')}`);
  }
}

/** The process id of the program started with this game's data folder, if it wrote one down. */
function running(game) {
  const file = join(game.data, 'pid.txt');
  return existsSync(file) ? Number(readFileSync(file, 'utf8')) : null;
}

/** Whether a process is still there. */
export function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // No such process; one that may not be signalled is still there.
    return error.code === 'EPERM';
  }
}

/** Waits until a process has ended, and ends it if it has not after `patience` ms. */
export async function ended(pid, patience = 8000) {
  const end = Date.now() + patience;
  while (alive(pid) && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
  if (!alive(pid)) return true;
  try {
    process.kill(pid);
  } catch {
    // It ended just now.
  }
  return false;
}

/** Asks the shell for one of the bridge's commands from the page, as the site does. A refusal comes back as `{ threw }`. */
export const ask = (session, command, args = {}) => session.wait('return await window.__tfbShell.invoke(arguments[0], arguments[1]);', command, args);

/** Starts collecting what the shell tells the page (`tfb-shell` events). */
export const listen = (session) =>
  session.run(`window.__told = []; if (!window.__telling) { window.__telling = true; addEventListener('tfb-shell', (e) => window.__told.push(e.detail)); }`);

/** What the shell has told the page since `listen`. */
export const told = (session) => session.run('return window.__told || [];');

/** Waits until the window shows the site (not the start page). */
export const atSite = (session, site) => until('the site to show', async () => (await session.url()).startsWith(site.url) && (await session.run('return document.readyState')) === 'complete', 30000);

/** The web addresses the shell handed to the player's browser (a test build writes them down instead). */
export const opened = (game) => {
  const file = join(game.data, 'opened.txt');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
};

/** The notifications the shell showed (a test build writes them down too), oldest first. */
export const notices = (game) => {
  const file = join(game.data, 'notices.txt');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
};

/** The program's windows on a Linux test display (two programs may run side by side). */
const windowsOf = (pid) => execFileSync('xdotool', ['search', '--all', '--pid', String(pid), '--name', '^TarkovFieldbook']).toString().trim().split('\n').filter(Boolean);

/**
 * Minimizes the program's window, or brings it back: a page that does not show is the page as it is
 * while the game is played in front of it.
 */
export function minimize(pid, on = true) {
  if (WINDOWS) {
    // 6 minimizes a window, 9 brings it back as it was.
    powershell(`${USER32}\n[void]$u::ShowWindowAsync((Get-Process -Id ${pid}).MainWindowHandle, ${on ? 6 : 9})`);
    return;
  }
  const windows = windowsOf(pid);
  for (const id of windows) spawnSync('xdotool', [on ? 'windowminimize' : 'windowmap', id], { stdio: 'ignore' });
  if (!on) spawnSync('xdotool', ['windowactivate', windows.at(-1)], { stdio: 'ignore' });
}

/** Brings the program's window to the front, where the keys go (on a Linux test display). */
export function front(pid) {
  execFileSync('xdotool', ['windowactivate', '--sync', windowsOf(pid).at(-1)], { stdio: 'ignore' });
}

/**
 * Puts a program behind, as it is while the game is played in front of it: on Linux another
 * program's window (`other`) is brought in front of it, on Windows, where a test may not choose
 * the window in front, its own window is minimized. Returns what puts it back.
 */
export function behind(pid, other) {
  if (!WINDOWS) {
    front(other);
    return () => front(pid);
  }
  minimize(pid);
  return () => minimize(pid, false);
}

/** Saves a picture of the window under a name, once the page has painted what it holds now. */
export async function picture(session, name) {
  mkdirSync(PICTURES, { recursive: true });
  await session.wait('await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, 1000); });');
  writeFileSync(join(PICTURES, `${name}.png`), await session.screenshot());
}
