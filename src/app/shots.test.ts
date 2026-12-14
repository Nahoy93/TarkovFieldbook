// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogsFolder } from './logsFolder.ts';
import { followShots, stopShots, useShots } from './shots.ts';

const shot = (time: string, n = 0) => `2026-12-14[${time}]_10.5, 2, -20_0, 0.70711, 0, 0.70711_9.81 (${n}).png`;

/** A Screenshots folder whose files can be added to while it is followed. */
function folder(names: string[]): LogsFolder {
  return {
    name: 'Screenshots',
    kind: 'directory',
    async *values() {
      for (const name of [...names]) yield { kind: 'file', name };
      yield { kind: 'directory', name: shot('20-29') };
    },
  } as unknown as LogsFolder;
}

const picker = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 14, 20, 30));
  picker.mockReset();
  Object.assign(window, { showDirectoryPicker: picker });
});

afterEach(() => {
  stopShots();
  vi.useRealTimers();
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
    expect(useShots.getState()).toEqual({ on: false, folder: '', found: 0, shot: null });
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
});
