import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The browser's audio, as far as the Morse code uses it: what was scheduled, and whether it may play. */
class FakeAudio {
  static last: FakeAudio | null = null;
  static allowed = true;
  state: 'running' | 'suspended' = FakeAudio.allowed ? 'running' : 'suspended';
  currentTime = 0;
  destination = {};
  oscillators: { frequency: { value: number }; started: number; stops: (number | undefined)[] }[] = [];
  gains: { events: [string, number, number][] }[] = [];
  constructor() {
    FakeAudio.last = this;
  }
  createOscillator() {
    const osc = {
      frequency: { value: 0 },
      started: -1,
      stops: [] as (number | undefined)[],
      connect: (node: unknown) => node,
      start(at: number) {
        osc.started = at;
      },
      stop(at?: number) {
        osc.stops.push(at);
      },
    };
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    const events: [string, number, number][] = [];
    const node = {
      events,
      gain: {
        setValueAtTime: (v: number, t: number) => events.push(['set', v, t]),
        linearRampToValueAtTime: (v: number, t: number) => events.push(['ramp', v, t]),
      },
      connect: (next: unknown) => next,
    };
    this.gains.push(node);
    return node;
  }
  resume = vi.fn(async () => {
    if (FakeAudio.allowed) this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
}

/** The module afresh (it keeps its audio and what plays), with its store. */
async function load() {
  vi.resetModules();
  const morse = await import('./morse.ts');
  const { useMorse } = await import('../sync/chatState.ts');
  return { ...morse, useMorse };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  FakeAudio.allowed = true;
  FakeAudio.last = null;
  vi.stubGlobal('AudioContext', FakeAudio);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Morse code', () => {
  it('writes a text in Morse code, Swedish letters too, and leaves out what it has no code for', async () => {
    const { toMorse } = await load();
    expect(toMorse('SOS')).toBe('... --- ...');
    expect(toMorse('Hej då!')).toBe('.... . .--- / -.. .--.- -.-.--');
    expect(toMorse('Åsa och Örjan är 2')).toBe('.--.- ... .- / --- -.-. .... / ---. .-. .--- .- -. / .-.- .-. / ..---');
    expect(toMorse('# ☺ ')).toBe('');
  });

  it('reads Morse code back into letters, every one it writes', async () => {
    const { fromMorse, toMorse } = await load();
    expect(fromMorse('.-')).toBe('A');
    expect(fromMorse('.--.-')).toBe('Å');
    expect(fromMorse('..--..')).toBe('?');
    expect(fromMorse('.-.-.-.-')).toBeNull();
    expect(fromMorse('')).toBeNull();
    const text = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÅÄÖÉÜ0123456789.,?\'!/()&:;=+-_"@';
    expect([...text].map((ch) => fromMorse(toMorse(ch))).join('')).toBe(text);
  });

  it('times the tones: a dash three dots, three between letters and seven between words, and no more than it may play', async () => {
    const { tones, MAX_SECONDS, UNIT } = await load();
    expect(tones('E')).toEqual({ tones: [[0, 1]], units: 4, cut: false });
    expect(tones('ET')).toEqual({ tones: [[0, 1], [4, 3]], units: 10, cut: false });
    expect(tones('E E')).toEqual({ tones: [[0, 1], [8, 1]], units: 12, cut: false });
    const long = tones('E'.repeat(400));
    expect(long.cut).toBe(true);
    expect(long.units * UNIT).toBeLessThanOrEqual(MAX_SECONDS);
    expect(long.tones).toHaveLength(Math.floor(MAX_SECONDS / UNIT / 4));
  });

  it('plays one message after another on the audio clock, shows which, and stops on request', async () => {
    const { playMorse, stopMorse, useMorse, UNIT } = await load();
    expect(await playMorse('SOS', 'Erik')).toBe(true);
    const audio = FakeAudio.last!;
    const [first] = audio.oscillators;
    expect(first.frequency.value).toBeGreaterThan(400);
    expect(first.started).toBeCloseTo(0.05);
    // Nine tones, each rising and falling, from silence.
    expect(audio.gains[0].events).toHaveLength(1 + 9 * 4);
    const units = 3 * (1 + 1) + 2 + (3 * (3 + 1) + 2) + 3 * (1 + 1) + 2;
    expect(first.stops).toEqual([expect.closeTo(0.05 + units * UNIT)]);

    // The next one waits for it, with a pause.
    expect(await playMorse('E', 'Anna')).toBe(true);
    expect(audio.oscillators[1].started).toBeCloseTo(0.05 + units * UNIT + 0.8);
    await vi.advanceTimersByTimeAsync(60);
    expect(useMorse.getState().playing).toEqual({ text: 'SOS', from: 'Erik', code: '... --- ...' });
    // A few wait at most.
    expect(await playMorse('A', 'Erik')).toBe(true);
    expect(await playMorse('B', 'Erik')).toBe(true);
    expect(await playMorse('C', 'Erik')).toBe(false);

    stopMorse();
    expect(audio.oscillators.every((osc) => osc.stops.length === 2)).toBe(true);
    expect(useMorse.getState().playing).toBeNull();
    // Once over, the sound card may rest.
    expect(await playMorse('E', 'Erik')).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(useMorse.getState().playing).toBeNull();
    expect(audio.suspend).toHaveBeenCalled();
  });

  it("sounds the player's key while it is down, a dot or dash of its own for its length, and a signal for sent or not", async () => {
    const { toneOn, toneOff, toneFor, beep } = await load();
    toneOn();
    const audio = FakeAudio.last!;
    expect(audio.oscillators).toHaveLength(1);
    expect(audio.oscillators[0].frequency.value).toBe(750);
    // Down twice is one tone; it ends when the key comes up.
    toneOn();
    expect(audio.oscillators).toHaveLength(1);
    expect(audio.oscillators[0].stops).toEqual([]);
    audio.currentTime = 0.3;
    toneOff();
    expect(audio.oscillators[0].stops).toEqual([expect.closeTo(0.31)]);
    toneOff();
    expect(audio.oscillators[0].stops).toHaveLength(1);

    toneFor(0.1);
    expect(audio.oscillators[1].started).toBeCloseTo(0.31);
    expect(audio.oscillators[1].stops).toEqual([expect.closeTo(0.41)]);
    beep(true);
    expect(audio.oscillators.slice(2).map((osc) => osc.frequency.value)).toEqual([880, 1320]);
    beep(false);
    expect(audio.oscillators.at(-1)!.frequency.value).toBe(220);
    // Quiet a moment later: the sound card may rest, but not while the key is down.
    toneOn();
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.suspend).not.toHaveBeenCalled();
    toneOff();
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.suspend).toHaveBeenCalled();
  });

  it('does not play where the browser has no sound, or waits for a click first', async () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(await (await load()).playMorse('SOS', 'Erik')).toBe(false);

    vi.stubGlobal('AudioContext', FakeAudio);
    FakeAudio.allowed = false;
    const { playMorse } = await load();
    const played = playMorse('SOS', 'Erik');
    await vi.advanceTimersByTimeAsync(500);
    expect(await played).toBe(false);
    expect(FakeAudio.last!.oscillators).toEqual([]);
    // After a click it may.
    FakeAudio.allowed = true;
    expect(await playMorse('SOS', 'Erik')).toBe(true);
  });
});
