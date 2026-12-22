// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toneFor, toneOff, toneOn } from '../app/morse.ts';
import { endLetter, resetKeyer, setChoosing } from '../app/morseKey.ts';
import { useChat, useChatPrefs } from '../sync/chatState.ts';
import { emptySync, useSync, type Friend } from '../sync/state.ts';
import { resetPageTime } from './bridge.ts';
import { applyKeys, heldInGame, listenKeys, resetKeys, wantedKeys } from './keys.ts';
import { resetDesktop, useDesktop } from './state.ts';
import { fakeShell } from './testing.ts';

vi.mock('../app/morse.ts', async (original) => ({ ...(await original<typeof import('../app/morse.ts')>()), toneOn: vi.fn(), toneOff: vi.fn(), toneFor: vi.fn(), beep: vi.fn() }));
const send = vi.fn((text: string) => text.length > 0);
vi.mock('../sync/chat.ts', () => ({ send: (text: string) => send(text) }));
vi.mock('../sync/api.ts', () => ({ syncServer: () => 'https://sync.test' }));

const FRIEND = { id: 'f'.repeat(22), key: 'k'.repeat(43), name: 'Vän', color: 0 } as unknown as Friend;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  resetKeyer();
  resetKeys();
  resetPageTime();
  useChat.setState({ draft: '', keying: '', addon: null });
  useChatPrefs.setState({ wpm: 12, morseKey: null, sendKey: null, gameKeys: true });
  useSync.setState({ ...emptySync(), friends: [FRIEND] });
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  delete (window as { __tfbShell?: unknown }).__tfbShell;
  resetDesktop();
});

describe('the Morse keys the Windows app takes for the game', () => {
  it('asks for the fixed three and the player’s own keys, once the player chats with someone', async () => {
    const shell = fakeShell();
    expect(wantedKeys()).toEqual({ on: true });
    await applyKeys();
    expect(shell.calls('keys')).toEqual([{ want: { on: true } }]);
    expect(useDesktop.getState().keys).toEqual({ on: true, got: ['dot', 'dash', 'send'], busy: [], refused: [] });

    // Nothing changed: the shell is not asked again.
    await applyKeys();
    expect(shell.calls('keys')).toHaveLength(1);

    useChatPrefs.setState({ morseKey: { code: 'F8', label: 'F8' }, sendKey: { code: 'KeyK', label: 'K' } });
    await applyKeys();
    expect(shell.calls('keys').at(-1)).toEqual({ want: { on: true, morse: 'F8', send: 'KeyK' } });
    // F8 types nothing and is taken; K types, so it is left to the app's own window.
    expect(useDesktop.getState().keys).toEqual({ on: true, got: ['dot', 'dash', 'send', 'morse'], busy: [], refused: ['own-send'] });
  });

  it('takes no key from other programs for someone who chats with nobody, or who turned it off', async () => {
    const shell = fakeShell();
    useSync.setState(emptySync());
    expect(wantedKeys()).toEqual({ on: false });
    await applyKeys();
    expect(shell.keys()).toMatchObject({ on: false, got: [] });

    useSync.setState({ ...emptySync(), shares: [{ id: 's'.repeat(22), token: 't'.repeat(22), key: 'k'.repeat(43), label: '', created: '' }] });
    expect(wantedKeys()).toEqual({ on: true });
    useChatPrefs.setState({ gameKeys: false, morseKey: { code: 'F8', label: 'F8' } });
    expect(wantedKeys()).toEqual({ on: false });
    await applyKeys();
    expect(shell.keys()).toMatchObject({ on: false, got: [] });
  });

  it('lets go of the keys while one is being chosen, so the next key pressed reaches the chat', async () => {
    const shell = fakeShell();
    useChatPrefs.setState({ morseKey: { code: 'F8', label: 'F8' } });
    await applyKeys();
    expect(shell.keys().got).toContain('morse');
    setChoosing(true);
    await applyKeys();
    expect(shell.keys()).toMatchObject({ on: false, got: [] });
    setChoosing(false);
    await applyKeys();
    expect(shell.keys().got).toContain('morse');
  });

  it('says which key another program already has', async () => {
    fakeShell({ busy: ['dash'] });
    await applyKeys();
    expect(useDesktop.getState().keys).toEqual({ on: true, got: ['dot', 'send'], busy: ['dash'], refused: [] });
  });

  it('asks again with the next change when the shell did not answer', async () => {
    const shell = fakeShell();
    const invoke = (window as unknown as { __tfbShell: { invoke: (c: string, a?: object) => Promise<unknown> } }).__tfbShell.invoke;
    Object.defineProperty(window, '__tfbShell', { value: { invoke: () => Promise.reject('io') }, configurable: true });
    await applyKeys();
    expect(useDesktop.getState().keys).toBeNull();
    Object.defineProperty(window, '__tfbShell', { value: { invoke }, configurable: true });
    await applyKeys();
    expect(shell.calls('keys')).toHaveLength(1);
    expect(useDesktop.getState().keys?.got).toEqual(['dot', 'dash', 'send']);
  });
});

describe('the keys heard in the game', () => {
  it('writes with the fixed keys: a dot, a dash, and send', async () => {
    const shell = fakeShell();
    const sent: string[] = [];
    const off = listenKeys((result) => sent.push(result));
    // A: a dot and a dash, well timed by the shell's clock.
    shell.tell({ t: 'key', id: 'dot', down: true, at: 1000 });
    shell.tell({ t: 'key', id: 'dash', down: true, at: 1200 });
    // The keys' coming up says nothing.
    shell.tell({ t: 'key', id: 'dash', down: false, at: 1250 });
    expect(useChat.getState().keying).toBe('.-');
    expect(vi.mocked(toneFor)).toHaveBeenCalledTimes(2);
    shell.tell({ t: 'key', id: 'send', down: true, at: 2200 });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledWith('A');
    expect(sent).toEqual(['sent']);
    expect(useChat.getState().draft).toBe('');

    off();
    shell.tell({ t: 'key', id: 'dot', down: true, at: 5000 });
    expect(useChat.getState().keying).toBe('');
  });

  it('measures the player’s own Morse key by the shell’s clock, however late the page hears it', () => {
    const shell = fakeShell();
    const now = vi.spyOn(performance, 'now');
    const off = listenKeys(() => undefined);
    // N: a dash (300 ms) and a dot (100 ms). The page hears the first press 150 ms late and the rest on time.
    now.mockReturnValue(10_150);
    shell.tell({ t: 'key', id: 'morse', down: true, at: 1000 });
    expect(heldInGame()).toBe(true);
    expect(vi.mocked(toneOn)).toHaveBeenCalledTimes(1);
    now.mockReturnValue(10_300);
    shell.tell({ t: 'key', id: 'morse', down: false, at: 1300 });
    expect(heldInGame()).toBe(false);
    expect(vi.mocked(toneOff)).toHaveBeenCalledTimes(1);
    now.mockReturnValue(10_400);
    shell.tell({ t: 'key', id: 'morse', down: true, at: 1400 });
    now.mockReturnValue(10_500);
    shell.tell({ t: 'key', id: 'morse', down: false, at: 1500 });
    expect(useChat.getState().keying).toBe('-.');
    endLetter();
    expect(useChat.getState().draft).toBe('N');
    // A release too many (the keys were asked for anew meanwhile) does nothing.
    shell.tell({ t: 'key', id: 'morse', down: false, at: 1600 });
    expect(useChat.getState().keying).toBe('');
    off();
    now.mockRestore();
  });
});
