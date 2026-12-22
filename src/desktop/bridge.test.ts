// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ask, inShell, onShell, pageTime, resetPageTime, ShellError, type ShellEvent } from './bridge.ts';
import { fakeShell } from './testing.ts';

afterEach(() => {
  delete (window as { __tfbShell?: unknown }).__tfbShell;
  resetPageTime();
});

describe('the bridge to the Windows app', () => {
  it('is there only when the shell put its handle on the page', async () => {
    expect(inShell()).toBe(false);
    await expect(ask('hello')).rejects.toMatchObject({ name: 'ShellError', code: 'no-shell' });
    // Something else by that name is not the shell.
    Object.defineProperty(window, '__tfbShell', { value: { invoke: 'no' }, configurable: true });
    expect(inShell()).toBe(false);

    const shell = fakeShell();
    expect(inShell()).toBe(true);
    await expect(ask('hello')).resolves.toMatchObject({ api: 1, version: '0.1.0' });
    expect(shell.calls('hello')).toHaveLength(1);
  });

  it('says why the shell could not do it, in the shell’s own short word', async () => {
    fakeShell({ logs: null });
    const failed = await ask('list', { what: 'sessions' }).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(ShellError);
    expect((failed as ShellError).code).toBe('no-folder');
    // Anything that is not one of the shell's words is just a failure: no text of unknown origin is shown.
    Object.defineProperty(window, '__tfbShell', { value: { invoke: () => Promise.reject(new Error('<b>boom</b>')) }, configurable: true });
    await expect(ask('hello')).rejects.toMatchObject({ code: 'failed' });
    Object.defineProperty(window, '__tfbShell', { value: { invoke: () => Promise.reject('Not A Word!') }, configurable: true });
    await expect(ask('hello')).rejects.toMatchObject({ code: 'failed' });
  });

  it('hears what the shell says, and nothing that is not one of its events', () => {
    const shell = fakeShell();
    const heard: ShellEvent[] = [];
    const off = onShell((e) => heard.push(e));
    shell.tell({ t: 'logs' });
    shell.tell({ t: 'shots' });
    shell.tell({ t: 'key', id: 'morse', down: true, at: 1234.5 });
    for (const detail of [null, 'logs', { t: 'other' }, { t: 'key', id: 'enter', down: true, at: 1 }, { t: 'key', id: 'dot', down: 'yes', at: 1 }, { t: 'key', id: 'dot', down: true, at: NaN }])
      window.dispatchEvent(new CustomEvent('tfb-shell', { detail }));
    expect(heard).toEqual([{ t: 'logs' }, { t: 'shots' }, { t: 'key', id: 'morse', down: true, at: 1234.5 }]);
    off();
    shell.tell({ t: 'logs' });
    expect(heard).toHaveLength(3);
  });

  it('keeps the time between two keys exactly as the shell measured it, however late they arrive', () => {
    const now = vi.spyOn(performance, 'now');
    // The first key reaches the page 40 ms late, the second on time: the press is still 100 ms long.
    now.mockReturnValue(5040);
    const down = pageTime(1000);
    now.mockReturnValue(5100);
    const up = pageTime(1100);
    expect(up - down).toBe(100);
    expect(down).toBe(5040);
    now.mockRestore();
  });
});
