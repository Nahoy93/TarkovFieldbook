/**
 * Starts the site's side of the Windows app (main.tsx runs it there, and nowhere else): says hello
 * to the shell, tells it which of the game's folders the app follows, so it can say when they change
 * while the game is in front, keeps the Morse keys in the game in step with the player's choices,
 * tidies old screenshots away if the player asked for that, lets the program update itself, and,
 * the first time, offers to follow the game the shell found.
 */
import { useLive } from '../app/liveFlag.ts';
import { wasFollowing } from '../app/logsFolder.ts';
import { local } from '../app/safe.ts';
import { followShots, stopShots, useShots } from '../app/shots.ts';
import { useChatPrefs } from '../sync/chatState.ts';
import { useSync } from '../sync/state.ts';
import { ask, type ShellFolder } from './bridge.ts';
import { applyKeys } from './keys.ts';
import { findShellFolder, hello, pickShellFolder, useDesktop, type FolderKind } from './state.ts';
import { startTidy } from './tidy.ts';
import { startUpdates } from './update.ts';

/** The offer to follow the game is made once; after an answer it is not made again. */
const ASKED = 'tarkovfieldbook.desktopAsked';

let watched = '';

/** The shell watches the folders the app follows now, and no others. */
function watch() {
  const want = { logs: useLive.getState().on, shots: useShots.getState().on };
  const key = `${want.logs}/${want.shots}`;
  if (key === watched) return;
  watched = key;
  void ask('watch', want).catch(() => {
    watched = '';
  });
}

export function setupDesktop(): () => void {
  void hello().then(
    (h) => {
      // The game was found and the player has not said yes or no yet.
      if (h.logs.there && !local.get(ASKED) && !wasFollowing() && !wasFollowing('shots')) useDesktop.setState({ offer: true });
    },
    () => undefined,
  );
  // A page that loaded again (a newer build of the site) starts from nothing: so does the shell.
  watched = 'unknown';
  watch();
  const offs = [
    useLive.subscribe(watch),
    useShots.subscribe(watch),
    useChatPrefs.subscribe(() => void applyKeys()),
    useSync.subscribe(() => void applyKeys()),
    startTidy(),
    startUpdates(),
  ];
  void applyKeys();
  return () => offs.forEach((off) => off());
}

/** The player's answer to the offer: follow the game's log and screenshots from now on, or not. */
export async function answerOffer(follow: boolean): Promise<{ logs: boolean; shots: boolean }> {
  local.set(ASKED, '1');
  useDesktop.setState({ offer: false });
  const done = { logs: false, shots: false };
  if (!follow) return done;
  try {
    const { startLive } = await import('../app/live.ts');
    await startLive();
    done.logs = true;
  } catch {
    // Told by the caller: the settings start it by hand.
  }
  try {
    await followShots();
    done.shots = true;
  } catch {
    // The same, on the map.
  }
  return done;
}

/**
 * The player picks another folder for the logs or the screenshots, or (`forget`) drops their choice
 * for the one the shell finds. A folder that is followed is followed anew, so what the new folder
 * holds already is learned and not told as news. Null: the picker was closed.
 */
export async function changeFolder(kind: FolderKind, forget = false): Promise<ShellFolder | null> {
  const folder = forget ? await findShellFolder(kind, true) : await pickShellFolder(kind);
  if (!folder) return null;
  if (kind === 'logs' && useLive.getState().on) {
    const live = await import('../app/live.ts');
    live.stopLive();
    await live.startLive().catch(() => undefined);
  }
  if (kind === 'shots' && useShots.getState().on) {
    stopShots();
    await followShots().catch(() => undefined);
  }
  return folder;
}
