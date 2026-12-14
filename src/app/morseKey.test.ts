// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeChatPrefs, useChat, useChatPrefs } from '../sync/chatState.ts';
import { beep, toMorse, toneFor, toneOff, toneOn } from './morse.ts';
import { ADDON, endLetter, keyDown, keyUp, listenAddon, resetKeyer, sendDraft, sign } from './morseKey.ts';

vi.mock('./morse.ts', async (original) => ({ ...(await original<typeof import('./morse.ts')>()), toneOn: vi.fn(), toneOff: vi.fn(), toneFor: vi.fn(), beep: vi.fn() }));
const send = vi.fn((text: string) => text.length > 0);
vi.mock('../sync/chat.ts', () => ({ send: (text: string) => send(text) }));

/** 12 words a minute: a dot is 100 ms. */
const UNIT = 100;

/** Keys a text with the bound key, well timed, from `at`; returns when the last key came up. */
function keyText(text: string, at: number): number {
  let t = at;
  for (const [w, word] of toMorse(text).split(' / ').entries()) {
    if (w > 0) t += 7 * UNIT;
    for (const [l, letter] of word.split(' ').entries()) {
      if (l > 0) t += 3 * UNIT;
      for (const [s, mark] of [...letter].entries()) {
        if (s > 0) t += UNIT;
        keyDown(t);
        t += (mark === '-' ? 3 : 1) * UNIT;
        keyUp(t);
      }
    }
  }
  return t;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  resetKeyer();
  useChat.setState({ draft: '', keying: '', addon: null });
  useChatPrefs.setState({ wpm: 12 });
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('keying Morse code', () => {
  it('turns one key into letters: a short press a dot, a long one a dash, a pause of three dots a letter, of seven a word', async () => {
    const end = keyText('HEJ DU', 1000);
    expect(useChat.getState().draft).toBe('HEJ D');
    expect(useChat.getState().keying).toBe('..-');
    // H, E, J, D and U: 4 + 1 + 4 + 3 + 3 presses.
    expect(vi.mocked(toneOn)).toHaveBeenCalledTimes(15);
    expect(vi.mocked(toneOff)).toHaveBeenCalledTimes(15);
    // The pause after the last ends it, with no space after.
    await vi.advanceTimersByTimeAsync(3 * UNIT);
    expect(useChat.getState()).toMatchObject({ draft: 'HEJ DU', keying: '' });
    // Sloppy keying is still read: a dot a little long, a dash a little short, a pause a little long.
    keyDown(end + 10 * UNIT);
    keyUp(end + 11.8 * UNIT);
    keyDown(end + 13.2 * UNIT);
    keyUp(end + 15.4 * UNIT);
    endLetter();
    expect(useChat.getState().draft).toBe('HEJ DU A');
  });

  it('keys slower or faster as chosen', () => {
    useChatPrefs.setState({ wpm: 8 });
    // A press of 250 ms is a dot at 8 words a minute (a dot is 150 ms), and a dash at 12.
    keyDown(0);
    keyUp(250);
    endLetter();
    useChatPrefs.setState({ wpm: 12 });
    keyDown(5000);
    keyUp(5250);
    endLetter();
    expect(useChat.getState().draft).toBe('E T');
  });

  it('takes the last letter away for eight dots, and gives a low tone for a code it does not know', () => {
    const end = keyText('HEJ', 0);
    endLetter();
    let t = end + 3 * UNIT;
    for (let i = 0; i < 8; i++) {
      keyDown(t);
      keyUp(t + UNIT);
      t += 2 * UNIT;
    }
    endLetter();
    expect(useChat.getState().draft).toBe('HE');
    // .-.-.-.- is nothing.
    for (const mark of '.-.-.-.-') {
      keyDown(t);
      t += (mark === '-' ? 3 : 1) * UNIT;
      keyUp(t);
      t += UNIT;
    }
    endLetter();
    expect(useChat.getState().draft).toBe('HE');
    expect(vi.mocked(beep)).toHaveBeenCalledWith(false);
  });

  it("reads the add-on's dot and dash keys, each heard for as long as it lasts", () => {
    sign('.', 0);
    sign('-', 200);
    expect(vi.mocked(toneFor).mock.calls).toEqual([[0.1], [0.3]]);
    // A new letter after a pause from the end of the dash.
    sign('-', 900);
    sign('.', 1300);
    endLetter();
    expect(useChat.getState().draft).toBe('AN');
  });

  it('sends the draft with the letter being keyed, and keeps it with a low tone when it cannot go', async () => {
    useChat.setState({ draft: 'HEJ' });
    sign('.', 0);
    sign('-', 200);
    expect(await sendDraft()).toBe('sent');
    expect(send).toHaveBeenCalledWith('HEJA');
    expect(useChat.getState()).toMatchObject({ draft: '', keying: '' });
    expect(vi.mocked(beep)).toHaveBeenLastCalledWith(true);

    expect(await sendDraft()).toBe('empty');
    expect(send).toHaveBeenCalledTimes(1);
    expect(vi.mocked(beep)).toHaveBeenLastCalledWith(false);

    // No one to send to yet.
    send.mockReturnValueOnce(false);
    useChat.setState({ draft: 'HEJ' });
    expect(await sendDraft()).toBe('unsent');
    expect(useChat.getState().draft).toBe('HEJ');
    expect(vi.mocked(beep)).toHaveBeenLastCalledWith(false);
  });

  it('keeps the keys and the speed chosen only when they are valid', () => {
    const keys = { morseKey: { code: 'F8', label: 'F8' }, sendKey: { code: 'KeyM', label: 'M' }, wpm: 16 };
    expect(sanitizeChatPrefs(keys)).toMatchObject(keys);
    expect(sanitizeChatPrefs({ morseKey: { code: 'F8"><b>', label: 'F8' }, sendKey: { code: 'F9', label: '' }, wpm: 30 })).toMatchObject({ morseKey: null, sendKey: null, wpm: 12 });
    expect(sanitizeChatPrefs({ morseKey: 'F8', sendKey: { code: 'F9', label: 'x'.repeat(33) }, wpm: '8' })).toMatchObject({ morseKey: null, sendKey: null, wpm: 12 });
    expect(sanitizeChatPrefs(null)).toMatchObject({ morseKey: null, sendKey: null, wpm: 12 });
  });

  it("takes the add-on's keys from the page's messages: hello, a dot, a dash and send, and not a held key's repeats", async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const said = vi.fn();
    const stop = listenAddon(said);
    const from = (type: string, extra = {}, source: MessageEventSource | null = window) =>
      window.dispatchEvent(new MessageEvent('message', { data: { source: ADDON, type, ...extra }, origin: location.origin, source }));

    from('hello', { version: '1.0.0' });
    expect(useChat.getState().addon).toBe('1.0.0');
    from('dot');
    // The held key's repeats, each sooner than the one before.
    now += 40;
    from('dot');
    now += 40;
    from('dot');
    now += 200;
    from('dash');
    // Not from this page: left alone.
    from('dot', {}, null);
    window.dispatchEvent(new MessageEvent('message', { data: { source: ADDON, type: 'dot' }, origin: 'https://example.com', source: window }));
    from('send');
    await vi.waitFor(() => expect(said).toHaveBeenCalledWith('sent'));
    expect(send).toHaveBeenCalledWith('A');
    stop();
    from('dot');
    expect(useChat.getState().keying).toBe('');
  });
});
