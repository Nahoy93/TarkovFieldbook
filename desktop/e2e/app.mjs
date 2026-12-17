/**
 * Starts the real app for a test: the shell built for the end-to-end tests (cargo feature `e2e`),
 * driven over WebDriver by tauri-driver, with a pretend game's folders and the local test site.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from './site.mjs';
import { Session, until } from './webdriver.mjs';

const WINDOWS = process.platform === 'win32';
export const BINARY = join(REPO, 'desktop', 'target', 'debug', WINDOWS ? 'tarkovfieldbook.exe' : 'tarkovfieldbook');
/** Where the tests' pictures go. */
export const PICTURES = join(REPO, 'desktop', 'target', 'e2e-pictures');

let port = 4700;

/**
 * Starts the app. `game` gives the folders; `site` the test site; `env` anything else the shell
 * should be told (TFB_PICK). Returns the WebDriver session and `stop`.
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
      stop: async () => {
        await session.end();
        driver.kill();
      },
    };
  } catch (error) {
    driver.kill();
    throw new Error(`${error.message}\n${output.join('')}`);
  }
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

/** Saves a picture of the window under a name. */
export async function picture(session, name) {
  mkdirSync(PICTURES, { recursive: true });
  writeFileSync(join(PICTURES, `${name}.png`), await session.screenshot());
}
