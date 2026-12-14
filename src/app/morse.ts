/**
 * Morse code for the chat: a friend's new message is heard as short and long tones (sync/chat.ts).
 * Each message's tones are put on the audio clock at once, so they keep time while the app is behind
 * the game, where the browser slows its timers down. One message plays at a time; a few more wait.
 * The player's own keying is heard here too (morseKey.ts): a tone while the key is down, and a short
 * signal when a message goes or a letter is not known.
 */
import { useMorse } from '../sync/chatState.ts';

/** International Morse code, with the Swedish letters. */
const CODE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  Å: '.--.-', Ä: '.-.-', Ö: '---.', É: '..-..', Ü: '..--',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
  '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.', '@': '.--.-.',
};

/** One unit (a dot) in seconds: 20 words a minute. A dash is three, the gap in a letter one, between letters three, between words seven. */
export const UNIT = 0.06;
/** The longest a message plays, in seconds: the rest of it is left out. */
export const MAX_SECONDS = 20;
/** How many messages wait at most while one plays. */
const MAX_WAITING = 3;
const PITCH = 650;
const VOLUME = 0.18;

const DECODE: Record<string, string> = Object.fromEntries(Object.entries(CODE).map(([ch, code]) => [code, ch]));

/** The letter a code stands for ('.-' is A), or null for none. */
export const fromMorse = (code: string): string | null => DECODE[code] ?? null;

/** A text in Morse code: the letters' codes with a space between, a word's with " / " (letters it has no code for are left out). */
export function toMorse(text: string): string {
  return text
    .toUpperCase()
    .split(/\s+/)
    .map((word) => [...word].flatMap((ch) => CODE[ch] ?? []).join(' '))
    .filter(Boolean)
    .join(' / ');
}

/**
 * A text's tones, as [start, length] in units, and how long it takes in units: what fits in
 * MAX_SECONDS, whole letters only (`cut` when some was left out).
 */
export function tones(text: string): { tones: [number, number][]; units: number; cut: boolean } {
  const out: [number, number][] = [];
  const max = Math.floor(MAX_SECONDS / UNIT);
  let t = 0;
  for (const [i, word] of toMorse(text).split(' / ').entries()) {
    if (!word) continue;
    if (i > 0) t += 4;
    for (const letter of word.split(' ')) {
      const length = [...letter].reduce((sum, s) => sum + (s === '-' ? 4 : 2), 0);
      if (t + length > max) return { tones: out, units: t, cut: true };
      for (const s of letter) {
        const len = s === '-' ? 3 : 1;
        out.push([t, len]);
        t += len + 1;
      }
      t += 2;
    }
  }
  return { tones: out, units: t, cut: false };
}

let audio: AudioContext | null = null;
/** The player's key tone while their key is down. */
let key: { osc: OscillatorNode; gain: GainNode } | null = null;
let resting: ReturnType<typeof setTimeout> | undefined;
/** The pitch of the player's own keying, a little above the friends'. */
const KEY_PITCH = 750;
/** The messages put on the audio clock: when each starts and ends (in the clock's seconds). */
let queue: { osc: OscillatorNode; start: number; end: number; text: string; from: string }[] = [];
let timers: ReturnType<typeof setTimeout>[] = [];

function context(): AudioContext | null {
  if (audio) return audio;
  const Ctx = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  audio = new Ctx();
  return audio;
}

/** The audio may start: the browser lets it once the player has clicked or typed in the app. */
async function ready(ctx: AudioContext): Promise<boolean> {
  if (ctx.state === 'running') return true;
  // Without a click first, the browser keeps it waiting: given a moment, then left.
  await Promise.race([ctx.resume().catch(() => undefined), new Promise((done) => setTimeout(done, 400))]);
  return (ctx.state as AudioContextState) === 'running';
}

/** Shows which message plays (the bar that can stop it), by the audio clock. */
function follow(ctx: AudioContext) {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  for (const item of queue) {
    const at = (item.start - ctx.currentTime) * 1000;
    timers.push(setTimeout(() => useMorse.setState({ playing: { text: item.text, from: item.from, code: toMorse(item.text) } }), Math.max(0, at)));
  }
  const last = queue.at(-1);
  if (last)
    timers.push(
      setTimeout(
        () => {
          queue = [];
          useMorse.setState({ playing: null });
          rest(ctx);
        },
        Math.max(0, (last.end - ctx.currentTime) * 1000),
      ),
    );
}

/**
 * Plays a message as Morse code after the ones playing (`from`: who wrote it, for the bar). False
 * when it cannot: no sound in this browser, the browser waits for a click, or too many wait already.
 */
export async function playMorse(text: string, from: string): Promise<boolean> {
  const ctx = context();
  if (!ctx || !(await ready(ctx))) return false;
  queue = queue.filter((item) => item.end > ctx.currentTime);
  if (queue.length > MAX_WAITING) return false;
  const { tones: list, units } = tones(text);
  if (!list.length) return false;
  // After the one before, with a pause.
  const before = queue.at(-1);
  const start = Math.max(ctx.currentTime + 0.05, before ? before.end + 0.8 : 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = PITCH;
  gain.gain.setValueAtTime(0, start);
  // Each tone rises and falls in a few milliseconds, so it does not click.
  for (const [at, len] of list) {
    const on = start + at * UNIT;
    const off = on + len * UNIT;
    gain.gain.setValueAtTime(0, on);
    gain.gain.linearRampToValueAtTime(VOLUME, on + 0.005);
    gain.gain.setValueAtTime(VOLUME, off - 0.005);
    gain.gain.linearRampToValueAtTime(0, off);
  }
  osc.connect(gain).connect(ctx.destination);
  const end = start + units * UNIT;
  osc.start(start);
  osc.stop(end);
  queue.push({ osc, start, end, text, from });
  follow(ctx);
  return true;
}

/** Quiet until the next sound: the sound card may rest, unless the player keys or a message plays. */
function rest(ctx: AudioContext) {
  clearTimeout(resting);
  resting = setTimeout(() => {
    if (!key && !queue.some((item) => item.end > ctx.currentTime)) void ctx.suspend().catch(() => undefined);
  }, 1500);
}

/** The audio, woken for the player's keying (the browser allows it once the player has clicked in the app). */
function awake(): AudioContext | null {
  const ctx = context();
  if (!ctx) return null;
  clearTimeout(resting);
  if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  return ctx;
}

/** A tone on the audio clock: from `at` for `length` seconds, rising and falling so it does not click. */
function tone(ctx: AudioContext, pitch: number, at: number, length: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = pitch;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(VOLUME, at + 0.005);
  gain.gain.setValueAtTime(VOLUME, at + length - 0.005);
  gain.gain.linearRampToValueAtTime(0, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length);
}

/** The player's key goes down: its tone sounds until toneOff. */
export function toneOn() {
  const ctx = awake();
  if (!ctx || key) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = KEY_PITCH;
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(VOLUME, ctx.currentTime + 0.005);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime);
  key = { osc, gain };
}

/** … and comes up. */
export function toneOff() {
  const ctx = audio;
  if (!ctx || !key) return;
  const now = ctx.currentTime;
  key.gain.gain.setValueAtTime(VOLUME, now);
  key.gain.gain.linearRampToValueAtTime(0, now + 0.005);
  key.osc.stop(now + 0.01);
  key = null;
  rest(ctx);
}

/** A dot or a dash keyed on a key of its own (the browser add-on's), heard for its length in seconds. */
export function toneFor(seconds: number) {
  const ctx = awake();
  if (!ctx) return;
  tone(ctx, KEY_PITCH, ctx.currentTime + 0.01, seconds);
  rest(ctx);
}

/** A message went (two short rising tones), or did not, or a letter was not known (one low tone). */
export function beep(ok: boolean) {
  const ctx = awake();
  if (!ctx) return;
  const at = ctx.currentTime + 0.01;
  if (ok) {
    tone(ctx, 880, at, 0.07);
    tone(ctx, 1320, at + 0.09, 0.07);
  } else tone(ctx, 220, at, 0.25);
  rest(ctx);
}

/** Stops the Morse code playing, and the messages waiting. */
export function stopMorse() {
  for (const item of queue)
    try {
      item.osc.stop();
    } catch {
      // Not started, or already over.
    }
  queue = [];
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  useMorse.setState({ playing: null });
}

useMorse.setState({ stop: stopMorse });
