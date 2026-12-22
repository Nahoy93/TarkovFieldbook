// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { fakeShell } from '../desktop/testing.ts';
import { folderSource, newestSession, sessionOrder, sessionTime, shellSource } from './logSource.ts';
import type { LogsFolder } from './logsFolder.ts';

const MORNING = 'log_2026.12.17_9-05-22_1.0.0.5.42334';
const EVENING = 'log_2026.12.17_18-03-22_1.0.0.5.42334';
const NEXT_DAY = 'log_2026.12.18_0-10-00_1.0.0.5.42334';

/** A folder as the browser gives it: session folders with files whose text can grow. */
function folder(sessions: Record<string, Record<string, string>>): LogsFolder {
  const dir = (name: string, files: Record<string, string>) => ({
    kind: 'directory',
    name,
    async *values() {
      for (const file of Object.keys(files)) yield { kind: 'file', name: file, getFile: async () => new File([files[file]], file) };
      yield { kind: 'directory', name: 'crashes' };
    },
  });
  return {
    kind: 'directory',
    name: 'Logs',
    async *values() {
      for (const [name, files] of Object.entries(sessions)) yield dir(name, files);
      yield { kind: 'file', name: 'log_readme.txt' };
      yield dir('backup', {});
    },
  } as unknown as LogsFolder;
}

afterEach(() => {
  delete (window as { __tfbShell?: unknown }).__tfbShell;
});

describe('the sessions of a Logs folder', () => {
  it('reads when a session started from its name', () => {
    expect(sessionTime(MORNING)).toEqual([2026, 12, 17, 9, 5, 22]);
    expect(sessionTime('log_2026.12.17_18-03-22')).toEqual([2026, 12, 17, 18, 3, 22]);
    expect(sessionTime('LOG_2026.12.17_18-03-22_1.0')).toEqual([2026, 12, 17, 18, 3, 22]);
    expect(sessionTime('log_backup')).toBeNull();
    expect(sessionTime('2026.12.17_18-03-22')).toBeNull();
  });

  it('knows the newest by its start, not by its name: the game writes the hour without a leading zero', () => {
    // By name, 9 o'clock would come after 18.
    expect(MORNING > EVENING).toBe(true);
    expect(newestSession([EVENING, MORNING])).toBe(EVENING);
    expect(newestSession([MORNING, NEXT_DAY, EVENING])).toBe(NEXT_DAY);
    expect([NEXT_DAY, EVENING, 'log_old', MORNING].sort(sessionOrder)).toEqual(['log_old', MORNING, EVENING, NEXT_DAY]);
    expect(newestSession([])).toBeUndefined();
  });
});

describe('a folder the browser may read, as a source of logs', () => {
  it('lists the sessions and their logs, and reads a log from where the last read stopped', async () => {
    const files = { 'application.log': 'one\ntwo\nthr', 'notes.txt': 'x' };
    const source = folderSource(folder({ [EVENING]: files, [MORNING]: {} }));
    expect(source.name).toBe('Logs');
    expect(await source.sessions()).toEqual([EVENING, MORNING]);
    expect(await source.files(EVENING)).toEqual([{ name: 'application.log', size: 11 }]);

    // Whole lines only: the line the game has not finished waits for its end.
    const first = await source.read(EVENING, 'application.log', 0);
    expect(first).toEqual({ text: 'one\ntwo\n', next: 8, more: false });
    expect(await source.read(EVENING, 'application.log', first.next)).toEqual({ text: '', next: 8, more: false });

    files['application.log'] += 'ee\nfåur\n';
    expect(await source.read(EVENING, 'application.log', first.next)).toEqual({ text: 'three\nfåur\n', next: 20, more: false });

    // Replaced by a shorter file: read from its top.
    files['application.log'] = 'new\n';
    expect(await source.read(EVENING, 'application.log', 20)).toEqual({ text: 'new\n', next: 4, more: false });
    await expect(source.read(EVENING, 'other.log', 0)).rejects.toThrow();
  });
});

describe('the Windows app’s shell, as a source of logs', () => {
  it('asks the shell for the sessions, the logs and each piece', async () => {
    const shell = fakeShell({ logs: { [EVENING]: { 'application.log': 'one\ntwo\nthr' } } });
    const source = shellSource('Logs');
    expect(await source.sessions()).toEqual([EVENING]);
    expect(await source.files(EVENING)).toEqual([{ name: 'application.log', size: 11 }]);
    expect(await source.read(EVENING, 'application.log', 0)).toEqual({ text: 'one\ntwo\n', next: 8, more: false });
    shell.game.logs![EVENING]['application.log'] += 'ee\n';
    expect(await source.read(EVENING, 'application.log', 8)).toEqual({ text: 'three\n', next: 14, more: false });
    expect(shell.calls('read').at(-1)).toEqual({ session: EVENING, file: 'application.log', from: 8 });
  });
});
