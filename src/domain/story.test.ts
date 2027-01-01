import { describe, expect, it } from 'vitest';
import { CHAPTERS, DECISIONS, ENDING_INFO, ENDINGS, EVIDENCE, MAJOR_EVIDENCE_NEEDED, type Text } from '../data/story.ts';
import { sanitizeStory } from '../state/profile.ts';
import { adviceFor, effectiveChoices, emptyStory, evidenceCount, isAsked, openWarnings, possibleEndings } from './story.ts';

const decision = (id: string) => DECISIONS.find((d) => d.id === id)!;

describe('story choices', () => {
  it('keeps every ending open before any choice', () => {
    expect(possibleEndings({})).toEqual([...ENDINGS]);
  });

  it('follows the three choices of The Ticket to each ending', () => {
    expect(possibleEndings({ kerman: 'refuse' })).toEqual(['survivor']);
    expect(possibleEndings({ kerman: 'accept' })).toEqual(['savior', 'debtor', 'fallen']);
    expect(possibleEndings({ kerman: 'accept', dirt: 'refuse' })).toEqual(['fallen']);
    expect(possibleEndings({ kerman: 'accept', dirt: 'agree', evidence: 'all' })).toEqual(['savior']);
    expect(possibleEndings({ kerman: 'accept', dirt: 'agree', evidence: 'stop' })).toEqual(['debtor']);
  });

  it('ignores an answer to a question that is not asked after an earlier answer', () => {
    expect(isAsked(decision('dirt'), { kerman: 'refuse' })).toBe(false);
    expect(possibleEndings({ kerman: 'refuse', dirt: 'refuse' })).toEqual(['survivor']);
  });

  it('closes Savior when Skier is helped in the BTR quest', () => {
    expect(possibleEndings({ btr: 'skier' })).toEqual(['survivor', 'debtor', 'fallen']);
  });

  it('takes the BTR choice from the quest marked done, over a manual answer', () => {
    const story = { ...emptyStory(), choices: { btr: 'driver' } };
    expect(effectiveChoices(story, {})).toEqual({ btr: 'driver' });
    expect(effectiveChoices(story, { 'choose-your-friends-wisely': 'done' })).toEqual({ btr: 'skier' });
    expect(effectiveChoices(story, { 'choose-your-friends-wisely': 'failed' })).toEqual({ btr: 'driver' });
  });
});

describe('advice for the chosen ending', () => {
  it('warns where a choice would close the ending', () => {
    expect(adviceFor(decision('kerman'), 'savior', {})).toEqual({ advice: 'must', pick: 'accept' });
    expect(adviceFor(decision('kerman'), 'survivor', {})).toEqual({ advice: 'must', pick: 'refuse' });
    expect(adviceFor(decision('kerman'), 'savior', { kerman: 'refuse' })).toEqual({ advice: 'lost', pick: 'accept' });
    expect(adviceFor(decision('kerman'), 'savior', { kerman: 'accept' })).toEqual({ advice: 'ok', pick: 'accept' });
  });

  it('skips the choices that are not on the way to the ending', () => {
    expect(adviceFor(decision('dirt'), 'survivor', {}).advice).toBe('skip');
    expect(adviceFor(decision('evidence'), 'fallen', {}).advice).toBe('skip');
    expect(adviceFor(decision('evidence'), 'debtor', {})).toEqual({ advice: 'must', pick: 'stop' });
  });

  it('gives tips and a warning for the ARRS button', () => {
    expect(adviceFor(decision('case'), 'survivor', {})).toEqual({ advice: 'tip', pick: 'give' });
    expect(adviceFor(decision('case'), 'savior', {})).toEqual({ advice: 'free' });
    expect(adviceFor(decision('case'), 'survivor', { case: 'keep' })).toEqual({ advice: 'worse', pick: 'give' });
    expect(adviceFor(decision('arrs'), 'savior', {})).toEqual({ advice: 'risk', pick: 'pressed' });
    expect(adviceFor(decision('arrs'), 'debtor', {})).toEqual({ advice: 'free' });
  });

  it('lists the warnings still ahead, in story order', () => {
    expect(openWarnings('savior', {}).map((w) => w.decision.id)).toEqual(['btr', 'arrs', 'kerman', 'dirt', 'evidence']);
    expect(openWarnings('savior', { btr: 'driver', arrs: 'pressed', kerman: 'accept' }).map((w) => w.decision.id)).toEqual(['dirt', 'evidence']);
    expect(openWarnings('survivor', {}).map((w) => w.decision.id)).toEqual(['kerman']);
    expect(openWarnings('fallen', {}).map((w) => w.decision.id)).toEqual(['kerman', 'dirt']);
  });

  it('counts the major evidence ticked off', () => {
    expect(evidenceCount({ 'ev:arrs': true, 'ev:ms-a': true, 'ch:tour': true })).toBe(2);
  });
});

describe('story data', () => {
  const texts: Text[] = [];
  for (const d of DECISIONS) {
    texts.push(d.question, ...(d.why ? [d.why] : []));
    for (const o of d.options) texts.push(o.label, o.result);
  }
  for (const c of CHAPTERS) texts.push(c.about, c.start, ...c.steps, ...c.warnings);
  for (const e of ENDING_INFO) texts.push(e.tagline, e.cost, ...e.route, ...e.requirements.map((r) => r.text));
  for (const e of EVIDENCE) texts.push(e.where);

  it('has every text in Swedish and English', () => {
    for (const text of texts) {
      expect(text.sv.trim(), text.en).not.toBe('');
      expect(text.en.trim(), text.sv).not.toBe('');
    }
  });

  it('has The Ticket as the wiki has it since patch 1.4: Fence asks for kills, not co-op extracts, and a new letter costs more', () => {
    const savior = ENDING_INFO.find((e) => e.id === 'savior')!;
    const asked = savior.requirements.map((r) => r.text.en).join(' | ');
    expect(asked).toMatch(/5 PMCs in one raid on Interchange and 5 in one raid on Shoreline/);
    expect(asked).not.toMatch(/Co-op|Friendship Bridge|Scav Lands/);
    // The id is still "coop", from when the assignment was two co-op extracts: a tick made then is kept.
    expect(savior.requirements.map((r) => r.id)).toContain('coop');
    const survivor = ENDING_INFO.find((e) => e.id === 'survivor')!;
    expect(survivor.route.map((step) => step.en).join(' ')).toMatch(/6,256,000 roubles/);
    expect(survivor.route.map((step) => step.sv).join(' ')).toMatch(/6 256 000 rubel/);
  });

  it('says that Boreas cannot be started with the poster in the seasonal mode', () => {
    const boreas = CHAPTERS.find((c) => c.id === 'boreas')!;
    expect(boreas.warnings.map((w) => w.en).join(' ')).toMatch(/seasonal mode.*poster/i);
    expect(boreas.warnings.map((w) => w.sv).join(' ')).toMatch(/säsongsläget.*affischen/i);
  });

  it('points only at decisions and evidence that exist, each once', () => {
    const decisions = CHAPTERS.flatMap((c) => c.decisions);
    const evidence = CHAPTERS.flatMap((c) => c.evidence);
    expect([...decisions].sort()).toEqual(DECISIONS.map((d) => d.id).sort());
    expect([...evidence].sort()).toEqual(EVIDENCE.map((e) => e.id).sort());
    expect(EVIDENCE.length).toBeGreaterThanOrEqual(MAJOR_EVIDENCE_NEEDED);
  });

  it('leaves every ending reachable by some answers', () => {
    for (const ending of ENDINGS) {
      const choices: Record<string, string> = {};
      for (const d of DECISIONS) {
        const a = adviceFor(d, ending, choices);
        if (a.pick && a.advice !== 'skip') choices[d.id] = a.pick;
      }
      expect(possibleEndings(choices), ending).toContain(ending);
    }
  });
});

describe('saved story progress', () => {
  it('keeps only valid goals, answers and boxes', () => {
    expect(sanitizeStory(undefined)).toEqual(emptyStory());
    expect(
      sanitizeStory({
        goal: 'savior',
        choices: { kerman: 'accept', dirt: 'maybe', nope: 'x' },
        checks: { 'ev:arrs': true, 'ch:tour': false, 'rq:savior:intel3': true, '<script>': true },
      }),
    ).toEqual({ goal: 'savior', choices: { kerman: 'accept' }, checks: { 'ev:arrs': true, 'rq:savior:intel3': true } });
    expect(sanitizeStory({ goal: 'hero' }).goal).toBeNull();
  });
});
