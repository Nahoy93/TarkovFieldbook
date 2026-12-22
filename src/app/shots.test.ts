// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDesktop, useDesktop } from '../desktop/state.ts';
import { fakeShell } from '../desktop/testing.ts';
import { savedFolder, setFollowing, wasFollowing, type LogsFolder } from './logsFolder.ts';
import { clearShot, followShots, resumeShots, stopShots, useShots } from './shots.ts';

// The test browser keeps no folders (no IndexedDB): the remembered one is given here.
vi.mock('./logsFolder.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('./logsFolder.ts')>()), savedFolder: vi.fn(async () => null) }));

const shot = (time: string, n = 0) => `2026-12-14[${time}]_10.5, 2, -20_0, 0.70711, 0, 0.70711_9.81 (${n}).png`;

/** A Screenshots folder whose files can be added to while it is followed. */
function folder(names: string[], allowed?: { now: 'granted' | 'prompt'; asked: 'granted' | 'denied' }): LogsFolder {
  return {
    name: 'Screenshots',
    kind: 'directory',
    async *values() {
      for (const name of [...names]) yield { kind: 'file', name };
      yield { kind: 'directory', name: shot('20-29') };
    },
    ...(allowed && { queryPermission: vi.fn(async () => allowed.now), requestPermission: vi.fn(async () => allowed.asked) }),
  } as unknown as LogsFolder;
}

const picker = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 14, 20, 30));
  picker.mockReset();
  vi.mocked(savedFolder).mockResolvedValue(null);
  Object.assign(window, { showDirectoryPicker: picker });
});

afterEach(() => {
  stopShots();
  localStorage.clear();
  vi.useRealTimers();
  delete (window as { __tfbShell?: unknown }).__tfbShell;
  resetDesktop();
});

describe('following the Screenshots folder', () => {
  it('shows a screenshot of the raid going on, and each new one', async () => {
    const names = [shot('18-02'), shot('20-21'), 'desktop.ini'];
    picker.mockResolvedValue(folder(names));
    await followShots();
    expect(picker).toHaveBeenCalledWith({ id: 'tarkov-screenshots', startIn: 'documents', mode: 'read' });
    // The screenshot from nine minutes ago is from this raid; the one from 18:02 is not.
    expect(useShots.getState()).toMatchObject({ on: true, folder: 'Screenshots', found: 2, shot: { name: shot('20-21'), x: 10.5, z: -20 } });

    names.push(shot('20-31'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(useShots.getState()).toMatchObject({ found: 3, shot: { name: shot('20-31') } });

    // Back from the game, the folder is looked at at once; two in the same minute: the later one.
    names.push(shot('20-32', 1), shot('20-32', 0));
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(useShots.getState().shot?.name).toBe(shot('20-32', 1));

    stopShots();
    expect(useShots.getState()).toEqual({ on: false, folder: '', found: 0, shot: null, resume: null });
    names.push(shot('20-33'));
    await vi.advanceTimersByTimeAsync(6000);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(useShots.getState().on).toBe(false);
  });

  it('waits for a screenshot when the folder has none from this raid', async () => {
    picker.mockResolvedValue(folder([shot('18-02')]));
    await followShots();
    expect(useShots.getState()).toMatchObject({ on: true, found: 1, shot: null });
  });

  it('starts nothing when the picker is closed', async () => {
    picker.mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError'));
    await expect(followShots()).rejects.toMatchObject({ name: 'AbortError' });
    expect(useShots.getState().on).toBe(false);
  });

  it('remembers that it follows the folder, and follows it again after a reload: at once when allowed, else after one click', async () => {
    picker.mockResolvedValue(folder([shot('20-21')]));
    await followShots();
    expect(wasFollowing('shots')).toBe(true);

    // The page reloads (still following), and the browser still lets the app read the folder.
    const reload = () => {
      stopShots();
      setFollowing(true, 'shots');
    };
    reload();
    vi.mocked(savedFolder).mockResolvedValue(folder([shot('20-21'), shot('20-25')], { now: 'granted', asked: 'granted' }));
    await resumeShots();
    expect(useShots.getState()).toMatchObject({ on: true, resume: null, shot: { name: shot('20-25') } });
    expect(picker).toHaveBeenCalledTimes(1);

    // The browser wants a click first: the map offers it, and the click needs no picker.
    reload();
    const remembered = folder([shot('20-21')], { now: 'prompt', asked: 'granted' });
    vi.mocked(savedFolder).mockResolvedValue(remembered);
    await resumeShots();
    expect(useShots.getState()).toMatchObject({ on: false, resume: 'Screenshots' });
    expect(remembered.requestPermission).not.toHaveBeenCalled();
    await followShots();
    expect(useShots.getState()).toMatchObject({ on: true, resume: null });
    expect(picker).toHaveBeenCalledTimes(1);

    // Turned down: nothing is offered again, and the next visit does not ask.
    reload();
    vi.mocked(savedFolder).mockResolvedValue(folder([shot('20-21')], { now: 'prompt', asked: 'denied' }));
    await resumeShots();
    await expect(followShots()).rejects.toMatchObject({ name: 'AbortError' });
    expect(useShots.getState()).toMatchObject({ on: false, resume: null });
    expect(wasFollowing('shots')).toBe(false);
  });

  it('takes the position off the map when the raid ends, until the next screenshot, also after a reload', async () => {
    picker.mockResolvedValue(folder([shot('20-21')]));
    await followShots();
    expect(useShots.getState().shot?.name).toBe(shot('20-21'));

    // Raid mode ended: no position, but the folder is still followed.
    clearShot();
    expect(useShots.getState()).toMatchObject({ on: true, found: 1, shot: null });
    await vi.advanceTimersByTimeAsync(3000);
    expect(useShots.getState().shot).toBeNull();

    // After a reload, neither that screenshot nor an older one comes back.
    const reload = () => {
      stopShots();
      setFollowing(true, 'shots');
    };
    reload();
    const names = [shot('20-15'), shot('20-21')];
    vi.mocked(savedFolder).mockResolvedValue(folder(names, { now: 'granted', asked: 'granted' }));
    await resumeShots();
    expect(useShots.getState()).toMatchObject({ on: true, found: 2, shot: null });

    // The next raid's first screenshot shows, and after a reload too.
    names.push(shot('20-26'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(useShots.getState().shot?.name).toBe(shot('20-26'));
    reload();
    await resumeShots();
    expect(useShots.getState().shot?.name).toBe(shot('20-26'));

    // Nothing on the map: nothing to take off.
    stopShots();
    clearShot();
    expect(useShots.getState()).toMatchObject({ on: false, shot: null });
  });

  it('does not follow again after the player stopped it', async () => {
    picker.mockResolvedValue(folder([shot('20-21')]));
    await followShots();
    stopShots();
    expect(wasFollowing('shots')).toBe(false);
    vi.mocked(savedFolder).mockResolvedValue(folder([shot('20-21')], { now: 'granted', asked: 'granted' }));
    await resumeShots();
    expect(useShots.getState()).toMatchObject({ on: false, resume: null });
  });
});

describe('following the Screenshots folder in the Windows app', () => {
  it('follows the folder its shell knows, asks nothing, and shows a screenshot the moment the shell says one came', async () => {
    const shell = fakeShell({ shots: [shot('18-02'), shot('20-21')] });
    await followShots();
    expect(picker).not.toHaveBeenCalled();
    expect(shell.calls('pick')).toEqual([]);
    expect(useShots.getState()).toMatchObject({ on: true, folder: 'Screenshots', found: 2, shot: { name: shot('20-21') }, resume: null });
    expect(wasFollowing('shots')).toBe(true);

    // The game is in front and the page's own timers are slow: the shell says when a screenshot came.
    shell.game.shots!.push(shot('20-31'));
    shell.tell({ t: 'shots' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useShots.getState()).toMatchObject({ found: 3, shot: { name: shot('20-31') } });

    // While nothing changed the shell is asked with the last listing's stamp, and answers "the same".
    const before = shell.calls('list').length;
    shell.tell({ t: 'shots' });
    shell.tell({ t: 'logs' });
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.calls('list')).toHaveLength(before + 1);
    expect(shell.calls('list').at(-1)).toMatchObject({ what: 'shots', stamp: expect.any(String) });
    expect(useShots.getState()).toMatchObject({ found: 3, shot: { name: shot('20-31') } });

    // Stopped: the shell is no longer listened to.
    stopShots();
    shell.game.shots!.push(shot('20-33'));
    shell.tell({ t: 'shots' });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useShots.getState().on).toBe(false);
  });

  it('follows the folder again at the next start, with no click', async () => {
    fakeShell({ shots: [shot('20-21')] });
    setFollowing(true, 'shots');
    await resumeShots();
    expect(useShots.getState()).toMatchObject({ on: true, resume: null, shot: { name: shot('20-21') } });
    expect(picker).not.toHaveBeenCalled();
  });

  it('follows a folder the game has not made yet', async () => {
    const shell = fakeShell({ shots: [] });
    await followShots();
    expect(useShots.getState()).toMatchObject({ on: true, found: 0, shot: null });
    shell.game.shots!.push(shot('20-31'));
    shell.tell({ t: 'shots' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useShots.getState().shot?.name).toBe(shot('20-31'));
  });

  it('lets the player pick another folder in Windows’ own picker, and starts nothing when it is closed', async () => {
    const shell = fakeShell({ shots: [shot('20-21')], picks: { shots: [shot('20-25')] } });
    await followShots(true);
    expect(shell.calls('pick')).toEqual([{ kind: 'shots' }]);
    expect(useShots.getState().shot?.name).toBe(shot('20-25'));
    expect(useDesktop.getState().shots).toMatchObject({ chosen: true });

    stopShots();
    shell.game.picks = {};
    await expect(followShots(true)).rejects.toMatchObject({ name: 'AbortError' });
    expect(useShots.getState().on).toBe(false);
  });

  it('asks for a folder when the shell knows none, and stops offering when that fails', async () => {
    const shell = fakeShell({ shots: null, picks: { shots: [shot('20-21')] } });
    await followShots();
    expect(shell.calls('pick')).toEqual([{ kind: 'shots' }]);
    expect(useShots.getState().on).toBe(true);

    stopShots();
    resetDesktop();
    shell.game.shots = null;
    shell.game.picks = {};
    setFollowing(true, 'shots');
    await resumeShots();
    expect(useShots.getState().on).toBe(false);
    expect(wasFollowing('shots')).toBe(false);
  });
});
