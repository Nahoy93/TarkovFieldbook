/**
 * The Windows app updates itself. Only the program around the site is meant: the site in its
 * window is always the newest. The shell asks GitHub whether a newer version of the program is out
 * and installs only what is signed with the project's own key (desktop/src-tauri/src/update.rs);
 * the site says when.
 *
 * A version that is known as the app starts is installed without a question, if the player left
 * that on and the game does not seem to be running: the app closes, and the new version starts by
 * itself. At any other time the app only says that a version is out, and the player chooses when.
 * Whether the game runs is judged by what the app reads anyway (a raid or a queue in the game's
 * log, and when the game last wrote to its logs), never by looking for the game's process.
 */
import { useLive } from '../app/liveFlag.ts';
import { wasFollowing } from '../app/logsFolder.ts';
import { useRaid, type RaidPhase } from '../app/raid.ts';
import { toast } from '../app/ui.tsx';
import i18n from '../i18n/index.ts';
import { ask, onShell, ShellError, updateReport } from './bridge.ts';
import { useDesktopPrefs } from './prefs.ts';
import { hello, tookUpdate, useDesktop } from './state.ts';

/** The game has written nothing to its logs for this long, in seconds: it does not seem to be running. */
export const QUIET_ENOUGH = 10 * 60;
/** A version known this soon after the app started is installed by itself, in milliseconds. Later, the player is asked. */
export const AT_START = 90_000;
/** An install begun this many times that did not take is not begun by itself again: the player can still start it. */
export const TRIES = 2;
/** The longest the game's log is waited for, before the app decides without it. */
const SETTLE = 20_000;

/** When the app started, on the page's clock. */
let started = 0;

/** Whether the game seems to be running: its log tells of a raid or a queue, or it wrote to its logs a moment ago. */
export const gameSeemsOn = (quiet: number | null, phase: RaidPhase): boolean => phase !== 'idle' || (quiet !== null && quiet < QUIET_ENOUGH);

/**
 * Resolves when the followed log has been read up to now, so that a raid going on is known. At
 * once when the game is not followed; and after a while come what may (the Logs folder is gone).
 */
function settled(): Promise<void> {
  if (!wasFollowing() || useLive.getState().on) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      off();
      clearTimeout(timer);
      resolve();
    };
    const off = useLive.subscribe((live) => {
      if (live.on) done();
    });
    const timer = setTimeout(done, SETTLE);
  });
}

/** The shell installs the newer version. One that works never answers: the program has ended, and the installer starts the new one. */
async function install(): Promise<void> {
  useDesktop.setState({ updating: 'installing' });
  try {
    tookUpdate(updateReport(await ask('update', { act: 'install' })));
  } catch (e) {
    if (e instanceof ShellError && e.code === 'no-update') useDesktop.setState({ newer: null, tried: 0 });
    else {
      toast({ title: i18n.t('desktop.update.failed'), sub: i18n.t('desktop.update.failedHelp'), icon: 'alert' });
      // How often it was begun is the shell's count.
      await ask('update', { act: 'look' }).then(
        (report) => tookUpdate(updateReport(report)),
        () => undefined,
      );
    }
  } finally {
    useDesktop.setState({ updating: 'no' });
  }
}

/** Installs the newer version now, because the player said so; the app starts again by itself. */
export async function installUpdate(): Promise<void> {
  const { newer, updating } = useDesktop.getState();
  if (newer && updating !== 'installing') await install();
}

/** Installs the newer version without a question, if that is what the player wants and the moment is right. */
async function byItself(): Promise<void> {
  const wanted = () => useDesktopPrefs.getState().autoUpdate;
  const now = useDesktop.getState();
  if (!now.updates || !now.newer || now.updating !== 'no') return;
  if (!wanted() || now.tried >= TRIES || performance.now() - started > AT_START) return;
  useDesktop.setState({ updating: 'deciding' });
  try {
    await settled();
    // Asked now: how long the game has been silent, and whether the version is still the one out.
    const report = updateReport(await ask('update', { act: 'look' }));
    tookUpdate(report);
    if (!report.on || !report.version || report.tried >= TRIES || !wanted()) return;
    if (gameSeemsOn(report.quiet, useRaid.getState().phase)) return;
    await install();
  } catch {
    // The shell did not answer: the version is offered instead.
  } finally {
    if (useDesktop.getState().updating === 'deciding') useDesktop.setState({ updating: 'no' });
  }
}

/** Asks whether a newer version is out, now (the settings' button). */
export async function lookForUpdate(): Promise<'newer' | 'newest' | 'failed'> {
  try {
    const report = updateReport(await ask('update', { act: 'check' }));
    tookUpdate(report);
    return report.version ? 'newer' : 'newest';
  } catch {
    return 'failed';
  }
}

/**
 * Starts with the app: a version the shell knew of from before, or finds as the app starts, is
 * installed by itself when the moment is right, and one found later is offered. Returns how to stop.
 */
export function startUpdates(): () => void {
  started = performance.now();
  void hello().then(
    () => void byItself(),
    () => undefined,
  );
  return onShell((event) => {
    if (event.t !== 'update') return;
    if (useDesktop.getState().newer !== event.version) useDesktop.setState({ updates: true, newer: event.version, tried: 0 });
    void byItself();
  });
}
