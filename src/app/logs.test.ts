import { describe, expect, it } from 'vitest';
import type { Task, Trader } from '../data/types.ts';
import { logHints, parseSession, scanLogs, sessionMode } from './logs.ts';

// Debut, Shootout Picnic and Delivery from the Past by the game's ids (src/state/legacy-ids.json).
const DEBUT = '5936d90786f7742b1420ba5b';
const PICNIC = '59674cd986f7744ab26e32f2';
const DELIVERY = '59674eb386f774539f14813a';
const TASKS = { [DEBUT]: 'debut', [PICNIC]: 'shootout-picnic', [DELIVERY]: 'delivery-from-the-past' };
const PVP = '66aa11bb22cc33dd44ee55ff';
const PVE = '66aa11bb22cc33dd44ee5600';

const line = (day: string, time: string, text: string) => `2026-12-${day} ${time} +01:00|1.0.0.2.42157|Info|${text}`;
/** A notification as the game writes it: a head line, then the message's JSON from "{" to "}". */
const chat = (day: string, time: string, type: number, template: string, id: string) =>
  [
    line(day, time, 'push-notifications|Got notification | ChatMessageReceived'),
    '{',
    '  "type": "new_message",',
    '  "message": {',
    `    "_id": "${id}",`,
    `    "type": ${type},`,
    `    "templateId": "${template} successMessageText",`,
    '    "items": {',
    '      "data": []',
    '    }',
    '  }',
    '}',
  ].join('\r\n');

/** The game names the session mode first, then the character (the profile) it chose. */
const application = (day: string, mode: string, profile: string) =>
  [line(day, '19:00:00.000', `application|Session mode: ${mode}`), line(day, '19:00:01.000', `application|SelectProfile ProfileId:${profile} AccountId:1234567`)].join('\n');

const file = (folder: string, name: string, text: string) => {
  const f = new File([text], name);
  Object.defineProperty(f, 'webkitRelativePath', { value: `Logs/${folder}/${name}` });
  return f;
};

describe('the game log', () => {
  it('knows the session modes', () => {
    expect(sessionMode('Regular')).toBe('pvp');
    expect(sessionMode('PVE')).toBe('pve');
    expect(sessionMode('Arena')).toBe('unknown');
  });

  it('reads the account, the mode, the character and the quest messages of a session', () => {
    const notes = [
      chat('01', '19:10:00.000', 10, DEBUT, 'm1'),
      chat('01', '19:20:00.000', 12, DEBUT, 'm2'),
      chat('01', '19:30:00.000', 1, PICNIC, 'm3'),
      chat('01', '19:40:00.000', 11, 'ffffffffffffffffffffffff', 'm4'),
      // Cut off at the end of the file: skipped.
      [line('01', '19:50:00.000', 'push-notifications|Got notification | ChatMessageReceived'), '{', '  "message": {'].join('\n'),
    ].join('\n');
    const s = parseSession(
      [
        { name: 'notifications_000.log', text: notes },
        { name: 'application_000.log', text: application('01', 'Pve', PVE) },
      ],
      TASKS,
    );
    expect(s.accounts).toEqual(['1234567']);
    expect(s.modes).toEqual([{ at: '2026-12-01 19:00:00.000', mode: 'pve' }]);
    expect(s.profiles).toEqual([{ at: '2026-12-01 19:00:01.000', id: PVE, account: '1234567' }]);
    expect(s.events).toEqual([
      { at: '2026-12-01 19:10:00.000', bsgId: DEBUT, taskId: 'debut', status: 'started', messageId: 'm1', profile: PVE },
      { at: '2026-12-01 19:20:00.000', bsgId: DEBUT, taskId: 'debut', status: 'finished', messageId: 'm2', profile: PVE },
      { at: '2026-12-01 19:40:00.000', bsgId: 'ffffffffffffffffffffffff', taskId: undefined, status: 'failed', messageId: 'm4', profile: PVE },
    ]);
  });

  it('sums up a folder of sessions per mode, keeping the last status of each quest', async () => {
    const scan = await scanLogs([
      file('log_2026.12.01_19-00-00', 'application_000.log', application('01', 'Regular', PVP)),
      file('log_2026.12.01_19-00-00', 'notifications_000.log', [chat('01', '19:10:00.000', 10, DEBUT, 'a'), chat('01', '19:20:00.000', 12, DEBUT, 'b')].join('\n')),
      file('log_2026.12.02_19-00-00', 'application_000.log', application('02', 'Pve', PVE)),
      file('log_2026.12.02_19-00-00', 'notifications_000.log', chat('02', '19:10:00.000', 11, DELIVERY, 'c')),
      file('log_2026.12.02_19-00-00', 'traces_000.log', 'not read'),
      file('log_2026.12.02_19-00-00', 'notifications_001.log', chat('02', '19:30:00.000', 12, 'ffffffffffffffffffffffff', 'd')),
    ]);
    expect(scan.files).toBe(5);
    expect(scan.sessions).toBe(2);
    expect(scan.accounts).toEqual([{ id: '1234567', mode: 'pve' }]);
    expect(scan.byMode.pvp).toEqual({ done: ['debut'], failed: [], active: [], seen: ['debut'] });
    expect(scan.byMode.pve).toEqual({ done: [], failed: ['delivery-from-the-past'], active: [], seen: ['delivery-from-the-past'] });
    expect(scan.older).toBe(0);
    expect(scan.unknown).toBe(1);
    expect([scan.first, scan.last]).toEqual(['2026-12-01 19:10:00.000', '2026-12-02 19:30:00.000']);
  });

  it('leaves out the quests of an older character in the same mode', async () => {
    // Last wipe's character finished Debut; this wipe's has only started Shootout Picnic so far.
    const scan = await scanLogs([
      file('log_2026.06.01_19-00-00', 'application_000.log', application('01', 'Regular', 'aaaaaaaaaaaaaaaaaaaaaaaa').replaceAll('2026-12', '2026-06')),
      file('log_2026.06.01_19-00-00', 'notifications_000.log', chat('01', '19:20:00.000', 12, DEBUT, 'old').replaceAll('2026-12', '2026-06')),
      file('log_2026.12.05_19-00-00', 'application_000.log', application('05', 'Regular', PVP)),
      file('log_2026.12.05_19-00-00', 'notifications_000.log', chat('05', '19:10:00.000', 10, PICNIC, 'new')),
    ]);
    expect(scan.byMode.pvp).toEqual({ done: [], failed: [], active: ['shootout-picnic'], seen: ['shootout-picnic'] });
    expect(scan.older).toBe(1);
    expect(scan.first).toBe('2026-12-05 19:10:00.000');
  });

  it('gives the faction, the lowest level and loyalty levels from the quests, as the game logs neither', () => {
    const task = (id: string, minLevel: number, faction: Task['faction'] = 'any', traderRequirements: Task['traderRequirements'] = []) =>
      [id, { id, minLevel, faction, traderRequirements } as Task] as const;
    const mechanic3 = { traderId: 'mechanic', type: 'level', compare: '>=', value: 3 };
    const tasks = new Map([
      task('debut', 1),
      task('gunsmith-m4a1', 15, 'usec'),
      task('textile-part-1', 12),
      task('collector', 40),
      task('gunsmith-part-12', 1, 'any', [mechanic3, { traderId: 'mechanic', type: 'reputation', compare: '>=', value: 0.5 }]),
    ]);
    const traders = [{ id: 'mechanic', name: 'Mechanic', levels: [{ level: 1 }, { level: 2, playerLevel: 12 }, { level: 3, playerLevel: 26 }] }] as Trader[];
    expect(logHints(['debut'], tasks, traders)).toEqual({ traders: {} });
    expect(logHints(['debut', 'gunsmith-m4a1', 'textile-part-1', 'unknown-quest'], tasks, traders)).toEqual({
      faction: { side: 'usec', taskId: 'gunsmith-m4a1' },
      level: { min: 15, taskId: 'gunsmith-m4a1' },
      traders: {},
    });
    // Mechanic LL3 needs level 26: the quest that needs it says more than its own level.
    expect(logHints(['gunsmith-m4a1', 'gunsmith-part-12'], tasks, traders)).toEqual({
      faction: { side: 'usec', taskId: 'gunsmith-m4a1' },
      level: { min: 26, taskId: 'gunsmith-part-12', trader: { id: 'mechanic', level: 3 } },
      traders: { mechanic: { level: 3, taskId: 'gunsmith-part-12' } },
    });
    expect(logHints(['gunsmith-part-12', 'collector'], tasks, traders).level).toEqual({ min: 40, taskId: 'collector' });
  });
});
