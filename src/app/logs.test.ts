import { describe, expect, it } from 'vitest';
import { parseSession, scanLogs, sessionMode } from './logs.ts';

// Debut, Shootout Picnic and Delivery from the Past by the game's ids (src/state/legacy-ids.json).
const DEBUT = '5936d90786f7742b1420ba5b';
const PICNIC = '59674cd986f7744ab26e32f2';
const DELIVERY = '59674eb386f774539f14813a';
const TASKS = { [DEBUT]: 'debut', [PICNIC]: 'shootout-picnic', [DELIVERY]: 'delivery-from-the-past' };

const line = (time: string, text: string) => `2026-12-01 ${time} +01:00|1.0.0.2.42157|Info|${text}`;
/** A notification as the game writes it: a head line, then the message's JSON from "{" to "}". */
const chat = (time: string, type: number, template: string, id: string) =>
  [
    line(time, 'push-notifications|Got notification | ChatMessageReceived'),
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

const application = (mode: string) =>
  [
    line('19:00:00.000', 'application|SelectProfile ProfileId:66aa11bb22cc33dd44ee55ff AccountId:1234567'),
    line('19:00:01.000', `application|Session mode: ${mode}`),
  ].join('\n');

describe('the game log', () => {
  it('knows the session modes', () => {
    expect(sessionMode('Regular')).toBe('pvp');
    expect(sessionMode('PVE')).toBe('pve');
    expect(sessionMode('Arena')).toBe('unknown');
  });

  it('reads the account, the mode and the quest messages of a session', () => {
    const notes = [
      chat('19:10:00.000', 10, DEBUT, 'm1'),
      chat('19:20:00.000', 12, DEBUT, 'm2'),
      chat('19:30:00.000', 1, PICNIC, 'm3'),
      chat('19:40:00.000', 11, 'ffffffffffffffffffffffff', 'm4'),
      // Cut off at the end of the file: skipped.
      [line('19:50:00.000', 'push-notifications|Got notification | ChatMessageReceived'), '{', '  "message": {'].join('\n'),
    ].join('\n');
    const s = parseSession(
      [
        { name: 'application_000.log', text: application('Pve') },
        { name: 'notifications_000.log', text: notes },
      ],
      TASKS,
    );
    expect(s.accounts).toEqual(['1234567']);
    expect(s.modes).toEqual([{ at: '2026-12-01 19:00:01.000', mode: 'pve' }]);
    expect(s.events).toEqual([
      { at: '2026-12-01 19:10:00.000', bsgId: DEBUT, taskId: 'debut', status: 'started', messageId: 'm1' },
      { at: '2026-12-01 19:20:00.000', bsgId: DEBUT, taskId: 'debut', status: 'finished', messageId: 'm2' },
      { at: '2026-12-01 19:40:00.000', bsgId: 'ffffffffffffffffffffffff', taskId: undefined, status: 'failed', messageId: 'm4' },
    ]);
  });

  it('sums up a folder of sessions per mode, keeping the last status of each quest', async () => {
    const file = (folder: string, name: string, text: string) => {
      const f = new File([text], name);
      Object.defineProperty(f, 'webkitRelativePath', { value: `Logs/${folder}/${name}` });
      return f;
    };
    const scan = await scanLogs([
      file('log_2026.12.01_19-00-00', 'application_000.log', application('Regular')),
      file('log_2026.12.01_19-00-00', 'notifications_000.log', [chat('19:10:00.000', 10, DEBUT, 'a'), chat('19:20:00.000', 12, DEBUT, 'b')].join('\n')),
      file('log_2026.12.02_19-00-00', 'application_000.log', application('Pve').replaceAll('2026-12-01', '2026-12-02')),
      file('log_2026.12.02_19-00-00', 'notifications_000.log', chat('19:10:00.000', 11, DELIVERY, 'c').replaceAll('2026-12-01', '2026-12-02')),
      file('log_2026.12.02_19-00-00', 'traces_000.log', 'not read'),
      file('log_2026.12.02_19-00-00', 'notifications_001.log', chat('19:30:00.000', 12, 'ffffffffffffffffffffffff', 'd').replaceAll('2026-12-01', '2026-12-02')),
    ]);
    expect(scan.files).toBe(5);
    expect(scan.sessions).toBe(2);
    expect(scan.accounts).toEqual([{ id: '1234567', mode: 'pve' }]);
    expect(scan.byMode.pvp).toEqual({ done: ['debut'], failed: [], active: [] });
    expect(scan.byMode.pve).toEqual({ done: [], failed: ['delivery-from-the-past'], active: [] });
    expect(scan.unknown).toBe(1);
    expect([scan.first, scan.last]).toEqual(['2026-12-01 19:10:00.000', '2026-12-02 19:30:00.000']);
  });
});
