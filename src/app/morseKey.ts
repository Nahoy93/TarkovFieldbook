/**
 * Writing in Morse code, for the chat: a key the player binds, where a short press is a dot and a
 * long one a dash, or a dot and a dash on keys of their own (the browser add-on's in extension/,
 * heard while the game has focus). The letters go into the chat's draft as they are known: a pause
 * of three dots ends a letter, of seven a word, and eight dots or more take the last letter away.
 * The send key sends the draft.
 *
 * Times are in milliseconds and come with each key, so the letters come out right also behind the
 * game, where the browser slows its timers: a timer only shows a letter sooner.
 */
import { MAX_TEXT, useChat, useChatPrefs } from '../sync/chatState.ts';
import { beep, fromMorse, toneFor, toneOff, toneOn } from './morse.ts';

/** A press this long or longer is a dash, in dots. */
const DASH_FROM = 2;
/** A pause this long or longer ends a letter, and this long a word, in dots. */
const LETTER_GAP = 3;
const WORD_GAP = 7;
/** Eight dots or more: the sign for a mistake, which takes the last letter away. */
const MISTAKE = /^\.{8,}$/;
/** The add-on's key held down repeats: a repeat comes sooner than this after the one before it (ms). */
const REPEAT = 70;

let downAt: number | null = null;
let lastEnd = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let choosing = false;
/** When each of the add-on's keys came last. */
let addonAt: Record<string, number> = {};

/** One dot in milliseconds at the player's speed (words a minute, by the word PARIS). */
export const unitMs = () => 1200 / useChatPrefs.getState().wpm;

/** While a key is being chosen in the chat, the bound keys do nothing. */
export function setChoosing(on: boolean) {
  choosing = on;
}
export const isChoosing = () => choosing;

/** The letter keyed so far is done: into the draft when its code is known, or a low tone when not. */
export function endLetter() {
  clearTimeout(timer);
  const { keying, draft } = useChat.getState();
  if (!keying) return;
  if (MISTAKE.test(keying)) {
    useChat.setState({ keying: '', draft: draft.replace(/\s+$/, '').slice(0, -1) });
    return;
  }
  const letter = fromMorse(keying);
  useChat.setState({ keying: '', draft: letter ? (draft + letter).slice(0, MAX_TEXT) : draft });
  if (!letter) beep(false);
}

/** Before the next dot or dash: the pause since the last says whether a letter, or a word, ended. */
function pause(at: number) {
  if (!lastEnd) return;
  const units = (at - lastEnd) / unitMs();
  if (units >= LETTER_GAP) endLetter();
  const { draft } = useChat.getState();
  if (units >= WORD_GAP && draft && !draft.endsWith(' ')) useChat.setState({ draft: `${draft} ` });
}

function add(sign: '.' | '-', end: number) {
  useChat.setState((s) => ({ keying: (s.keying + sign).slice(0, 12) }));
  lastEnd = end;
  clearTimeout(timer);
  timer = setTimeout(endLetter, LETTER_GAP * unitMs());
}

/** The bound key goes down: its tone sounds. */
export function keyDown(at: number) {
  if (downAt !== null) return;
  pause(at);
  clearTimeout(timer);
  downAt = at;
  toneOn();
}

/** … and comes up: a dot when the press was short, a dash when long. */
export function keyUp(at: number) {
  if (downAt === null) return;
  const held = at - downAt;
  downAt = null;
  toneOff();
  add(held < DASH_FROM * unitMs() ? '.' : '-', at);
}

/** A dot or a dash from a key of its own, heard for as long as it lasts. */
export function sign(kind: '.' | '-', at: number) {
  pause(at);
  const length = (kind === '.' ? 1 : 3) * unitMs();
  toneFor(length / 1000);
  add(kind, at + length);
}

/**
 * The send key: the letter being keyed ends, and the draft goes to the friends (two short tones), or
 * stays when it cannot go (one low tone): nothing written, or the player shares with no one yet.
 */
export async function sendDraft(): Promise<'sent' | 'empty' | 'unsent'> {
  endLetter();
  const text = useChat.getState().draft.trim();
  if (!text) {
    beep(false);
    return 'empty';
  }
  const { send } = await import('../sync/chat.ts');
  const sent = send(text);
  if (sent) useChat.setState({ draft: '' });
  beep(sent);
  return sent ? 'sent' : 'unsent';
}

/** The draft and the letter being keyed, gone. */
export function clearDraft() {
  clearTimeout(timer);
  lastEnd = 0;
  useChat.setState({ draft: '', keying: '' });
}

/** The browser add-on, packed by the build from extension/ (vite.config.ts names it too). */
export const ADDON_ZIP = 'tarkovfieldbook-morse.zip';

/** The add-on's messages to the page, and the page's to it (by window.postMessage). */
export const ADDON = 'tarkovfieldbook-addon';
export const PAGE = 'tarkovfieldbook-page';

/**
 * The browser add-on's keys: a dot, a dash and send, which it hears while the game has focus and
 * passes to this page. The add-on says hello when the page or it starts, so the chat can say it is there.
 */
export function listenAddon(onSend: (result: 'sent' | 'empty' | 'unsent') => void): () => void {
  const on = (e: MessageEvent) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const data = e.data as { source?: unknown; type?: unknown; version?: unknown } | null;
    if (data?.source !== ADDON) return;
    if (data.type === 'hello') {
      useChat.setState({ addon: typeof data.version === 'string' ? data.version.slice(0, 16) : '?' });
      return;
    }
    if (data.type !== 'dot' && data.type !== 'dash' && data.type !== 'send') return;
    const at = performance.now();
    const last = addonAt[data.type] ?? -Infinity;
    addonAt[data.type] = at;
    if (at - last < REPEAT) return;
    if (data.type === 'send') void sendDraft().then(onSend);
    else sign(data.type === 'dot' ? '.' : '-', at);
  };
  addEventListener('message', on);
  postMessage({ source: PAGE, type: 'hello' }, location.origin);
  return () => removeEventListener('message', on);
}

/** For tests: the keyer as it starts. */
export function resetKeyer() {
  clearTimeout(timer);
  downAt = null;
  lastEnd = 0;
  choosing = false;
  addonAt = {};
}
