import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Task, Trader } from '../data/types.ts';
import type { LogSource } from './logSource.ts';
import { followLogs, GAME_STOPPING, logHints, logParser, logTime, parseSession, scanLogs, scanSource, sessionMode, type Followed, type LogContext } from './logs.ts';

// The table of the game's quest ids is the one given here, not the built site's file.
vi.mock('../data/load.ts', () => ({ loadGameIds: async () => TASKS }));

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

/* ---------- Reading the logs as they are written ---------- */

/** The JSON of a notification, as the game writes it: from a line "{" to a line "}". */
const note = (day: string, time: string, name: string, json: object) => [line(day, time, `push-notifications|Got notification | ${name}`), JSON.stringify(json, null, 2)].join('\n');

const RAID = [
  line('17', '18:10:00.000', 'application|scene preset path:maps/woods_preset.bundle rcid:woods.scenespreset.asset'),
  line('17', '18:10:20.000', 'application|LocationLoaded:18.21 real:20.02 diff:1.81'),
  line('17', '18:12:00.000', 'application|MatchingCompleted:98.11 real:100.4 diff:2.29'),
  line('17', '18:12:01.000', "application|TRACE-NetworkGameCreate profileStatus: 'Profileid: 66aa11bb22cc33dd44ee55ff, Status: Busy, RaidMode: Online, Ip: 10.0.0.1, Port: 17000, Location: Woods, Sid: 10.0.0.1-17000_PIDxyz, GameMode: deathmatch, shortId: A1B2C3'"),
  line('17', '18:12:30.000', 'application|GameStarting:'),
  line('17', '18:12:40.000', 'application|GameStarted:'),
];

describe('reading a log as it is written', () => {
  it('knows the steps of a raid', () => {
    const parser = logParser(TASKS);
    expect(parser.feed('application.log', RAID.join('\n'))).toEqual([
      { type: 'raid', at: '2026-12-17 18:10:00.000', step: 'loading', scene: 'maps/woods_preset.bundle' },
      { type: 'raid', at: '2026-12-17 18:10:20.000', step: 'matching' },
      { type: 'raid', at: '2026-12-17 18:12:01.000', step: 'found', location: 'Woods', online: true, raidId: 'A1B2C3' },
      { type: 'raid', at: '2026-12-17 18:12:30.000', step: 'countdown' },
      { type: 'raid', at: '2026-12-17 18:12:40.000', step: 'started' },
    ]);
    const after = [
      line('17', '18:40:00.000', 'application|Network game matching aborted'),
      line('17', '18:40:01.000', 'application|Network game matching cancelled'),
      line('17', '18:41:00.000', 'application|Init: pstrGameVersion: 1.0.0.5.42334'),
      // Not the application log's own line: nothing.
      line('17', '18:42:00.000', 'backend|GameStarted is mentioned here'),
    ];
    expect(parser.feed('application.log', after.join('\n')).map((x) => (x.type === 'raid' ? x.step : x.type))).toEqual(['aborted', 'aborted', 'menu']);
    expect(parser.feed('notifications.log', note('17', '18:45:00.000', 'UserMatchOver', { type: 'userMatchOver', eventId: 'e1', location: 'Woods', shortId: 'A1B2C3' }))).toEqual([
      { type: 'raid', at: '2026-12-17 18:45:00.000', step: 'over', location: 'Woods', raidId: 'A1B2C3' },
    ]);
  });

  it('reads what the flea market and the insurance say', () => {
    const parser = logParser(TASKS);
    const sold = note('17', '19:00:00.000', 'ChatMessageReceived', {
      type: 'new_message',
      message: {
        _id: 'f1',
        type: 4,
        templateId: '5bdabfb886f7743e152e867e 0',
        systemData: { buyerNickname: 'Buyer', soldItem: '5448be9a4bdc2dfd2f8b456a', itemCount: 2 },
        items: { data: [{ _id: 'x', _tpl: '5449016a4bdc2d6f028b456f', upd: { StackObjectsCount: 45000 } }] },
      },
    });
    expect(parser.feed('n.log', sold)).toEqual([
      { type: 'flea', at: '2026-12-17 19:00:00.000', sold: true, messageId: 'f1', buyer: 'Buyer', count: 2, got: [{ tpl: '5449016a4bdc2d6f028b456f', count: 45000 }] },
    ]);
    const expired = note('17', '19:01:00.000', 'ChatMessageReceived', { message: { _id: 'f2', type: 4, templateId: '5bdabfe486f7743e1665df6e 0', systemData: { itemCount: 1 } } });
    expect(parser.feed('n.log', expired)).toEqual([{ type: 'flea', at: '2026-12-17 19:01:00.000', sold: false, messageId: 'f2', buyer: undefined, count: 1 }]);
    // Another message of the flea market's, a player's message and a message with nothing known in it: nothing.
    expect(parser.feed('n.log', note('17', '19:02:00.000', 'ChatMessageReceived', { message: { _id: 'f3', type: 4, templateId: 'other 0' } }))).toEqual([]);
    expect(parser.feed('n.log', note('17', '19:03:00.000', 'ChatMessageReceived', { message: { _id: 'p1', type: 1, text: 'hi' } }))).toEqual([]);
    expect(parser.feed('n.log', note('17', '19:04:00.000', 'ChatMessageReceived', { message: 'broken' }))).toEqual([]);
    expect(parser.feed('n.log', note('17', '19:05:00.000', 'ChatMessageReceived', { message: { _id: 'i1', type: 8, templateId: 'x' } }))).toEqual([{ type: 'insurance', at: '2026-12-17 19:05:00.000', messageId: 'i1' }]);
  });

  it('waits for the rest of a message that comes with a later piece', () => {
    const parser = logParser(TASKS);
    const whole = chat('17', '19:10:00.000', 12, DEBUT, 'm1').replaceAll('\r\n', '\n');
    const cut = whole.indexOf('"templateId"');
    expect(parser.feed('n.log', whole.slice(0, cut))).toEqual([]);
    expect(parser.feed('n.log', `${whole.slice(cut)}\n`)).toEqual([{ type: 'quest', at: '2026-12-17 19:10:00.000', bsgId: DEBUT, taskId: 'debut', status: 'finished', messageId: 'm1' }]);
    // A message that never ends is let go when the next entry comes; each file waits on its own.
    expect(parser.feed('n.log', `${line('17', '19:11:00.000', 'push-notifications|Got notification | ChatMessageReceived')}\n{\n  "message": {\n`)).toEqual([]);
    expect(parser.feed('a.log', '}\n')).toEqual([]);
    expect(parser.feed('n.log', `${line('17', '19:12:00.000', 'push-notifications|something else')}\n}\n`)).toEqual([]);
  });
});

/** A Logs folder in memory, as a source of logs: its files' text can grow. */
function memory(sessions: Record<string, Record<string, string>>): LogSource & { reads: string[] } {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const reads: string[] = [];
  return {
    name: 'Logs',
    reads,
    sessions: async () => Object.keys(sessions),
    files: async (session) => Object.entries(sessions[session]).map(([name, text]) => ({ name, size: bytes(text).length })),
    async read(session, file, from) {
      reads.push(`${file}@${from}`);
      const all = bytes(sessions[session][file]);
      const end = Math.max(from, all.lastIndexOf(10) + 1);
      return { text: new TextDecoder().decode(all.subarray(from, end)), next: end, more: false };
    },
  };
}

const MORNING = 'log_2026.12.17_9-05-22_1.0.0.5.42334';
const EVENING = 'log_2026.12.17_18-03-22_1.0.0.5.42334';

describe('following the game', () => {
  afterEach(() => vi.useRealTimers());

  const follow = async (sessions: Record<string, Record<string, string>>) => {
    vi.useFakeTimers();
    const told: { line: Followed; context: LogContext }[] = [];
    const source = memory(sessions);
    const following = await followLogs(source, (line, context) => told.push({ line, context }), 4000);
    const next = async () => {
      told.length = 0;
      await vi.advanceTimersByTimeAsync(4000);
      return told.map((t) => t.line);
    };
    return { told, source, following, next };
  };

  it('learns what the newest session holds, then tells what is added to it', async () => {
    const sessions = {
      // By name the morning's session would be the newest: it started at 9, the evening's at 18.
      [MORNING]: { 'application.log': `${application('17', 'Regular', PVP)}\n`, 'notifications.log': `${chat('17', '09:30:00.000', 12, PICNIC, 'old')}\n` },
      [EVENING]: { 'application.log': `${application('17', 'Pve', PVE)}\n`, 'notifications.log': `${chat('17', '19:10:00.000', 10, DEBUT, 'm1')}\n`, 'errors.log': 'x\n' },
    };
    const { told, source, following, next } = await follow(sessions);
    // Only learned: nothing of it is news.
    expect(told.every((t) => !t.context.live)).toBe(true);
    expect(told.map((t) => t.line.type)).toEqual(['session', 'mode', 'profile', 'quest']);
    expect(told[0].line).toMatchObject({ type: 'session', name: EVENING });
    expect(source.reads).toEqual(['application.log@0', 'notifications.log@0']);

    // Nothing new: no log is read again.
    source.reads.length = 0;
    expect(await next()).toEqual([]);
    expect(source.reads).toEqual([]);

    sessions[EVENING]['notifications.log'] += `${chat('17', '19:20:00.000', 12, DEBUT, 'm2')}\n`;
    expect(await next()).toEqual([{ type: 'quest', at: '2026-12-17 19:20:00.000', bsgId: DEBUT, taskId: 'debut', status: 'finished', messageId: 'm2' }]);
    // In the game mode and for the character of the session, and read from where the last read stopped.
    expect(told[0].context).toEqual({ live: true, mode: 'pve', profile: PVE });
    expect(source.reads).toHaveLength(1);
    expect(source.reads[0]).toMatch(/^notifications\.log@[1-9]\d*$/);

    // The same message once more (the log was written again): told once.
    sessions[EVENING]['notifications.log'] += `${chat('17', '19:20:00.000', 12, DEBUT, 'm2')}\n`;
    expect(await next()).toEqual([]);

    following.stop();
    sessions[EVENING]['notifications.log'] += `${chat('17', '19:30:00.000', 12, PICNIC, 'm3')}\n`;
    expect(await next()).toEqual([]);
  });

  it('follows a session the game starts later from its top, in its own mode', async () => {
    const sessions: Record<string, Record<string, string>> = { [MORNING]: { 'application.log': `${application('17', 'Regular', PVP)}\n` } };
    const { told, next } = await follow(sessions);
    sessions[EVENING] = { 'application.log': `${application('17', 'Pve', PVE)}\n`, 'notifications.log': `${chat('17', '19:10:00.000', 10, DEBUT, 'm1')}\n` };
    expect((await next()).map((x) => x.type)).toEqual(['session', 'mode', 'profile', 'quest']);
    expect(told.every((t) => t.context.live)).toBe(true);
    expect(told[3].context).toEqual({ live: true, mode: 'pve', profile: PVE });
  });

  it('tells what the first session of an empty folder says as news', async () => {
    const sessions: Record<string, Record<string, string>> = {};
    const { told, next } = await follow(sessions);
    expect(told).toEqual([]);
    sessions[EVENING] = { 'application.log': `${RAID.join('\n')}\n` };
    const lines = await next();
    expect(lines.map((x) => (x.type === 'raid' ? x.step : x.type))).toEqual(['session', 'loading', 'matching', 'found', 'countdown', 'started']);
    expect(told.every((t) => t.context.live)).toBe(true);
  });

  it('sees in the game’s own output log that a raid is ending, and reads nothing else of it', async () => {
    const sessions = { [EVENING]: { 'application.log': `${RAID.join('\n')}\n`, 'output_log.log': `old\n${GAME_STOPPING}\nolder\n` } };
    const { told, source, next } = await follow(sessions);
    // What the output log held before is not read at all.
    expect(source.reads).toEqual(['application.log@0']);
    expect(told.some((t) => t.line.type === 'raid' && t.line.step === 'stopping')).toBe(false);

    vi.setSystemTime(new Date(2026, 11, 17, 18, 44, 5, 120));
    sessions[EVENING]['output_log.log'] += `UnityEngine.Debug:Log\nEFT.NetworkGame\`1:GameStopping()\nmore\n`;
    const lines = await next();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ type: 'raid', step: 'stopping' });
    expect(logTime(new Date(2026, 11, 17, 18, 44, 5, 120))).toBe('2026-12-17 18:44:05.120');
  });

  it('looks at once when asked, and once more when asked while it looks', async () => {
    const sessions = { [EVENING]: { 'notifications.log': '' } };
    const { told, following } = await follow(sessions);
    told.length = 0;
    sessions[EVENING]['notifications.log'] += `${chat('17', '19:20:00.000', 12, DEBUT, 'm2')}\n`;
    following.look();
    following.look();
    sessions[EVENING]['notifications.log'] += `${chat('17', '19:21:00.000', 12, PICNIC, 'm3')}\n`;
    await vi.advanceTimersByTimeAsync(0);
    expect(told.map((t) => t.line.type === 'quest' && t.line.messageId)).toEqual(['m2', 'm3']);
  });

  it('goes on when the folder cannot be read for a while, and fails at the start when it cannot be read at all', async () => {
    const sessions = { [EVENING]: { 'notifications.log': '' } };
    const { source, next } = await follow(sessions);
    const sessionsOf = source.sessions;
    source.sessions = async () => {
      throw new Error('gone');
    };
    expect(await next()).toEqual([]);
    source.sessions = sessionsOf;
    sessions[EVENING]['notifications.log'] += `${chat('17', '19:20:00.000', 12, DEBUT, 'm2')}\n`;
    expect(await next()).toHaveLength(1);

    const broken = memory({});
    broken.sessions = async () => {
      throw new Error('no such folder');
    };
    await expect(followLogs(broken, () => undefined)).rejects.toThrow('no such folder');
  });
});

describe('reading every session through a source', () => {
  it('sums up the sessions like a chosen folder, and says how far it has come', async () => {
    const source = memory({
      [MORNING]: { 'application_000.log': `${application('17', 'Regular', PVP)}\n`, 'notifications_000.log': `${chat('17', '09:30:00.000', 12, PICNIC, 'a')}\n`, 'errors.log': 'x\n' },
      [EVENING]: { 'application_000.log': `${application('17', 'Pve', PVE)}\n`, 'notifications_000.log': `${chat('17', '19:10:00.000', 10, DEBUT, 'b')}\n${chat('17', '19:20:00.000', 12, DEBUT, 'c')}\n` },
      log_empty: {},
    });
    const progress: string[] = [];
    const scan = await scanSource(source, (done, total) => progress.push(`${done}/${total}`));
    expect(progress).toEqual(['1/3', '2/3', '3/3']);
    expect(scan).toMatchObject({ files: 4, sessions: 2, unknown: 0 });
    expect(scan.byMode.pvp.done).toEqual(['shootout-picnic']);
    expect(scan.byMode.pve.done).toEqual(['debut']);
    expect(source.reads.some((r) => r.startsWith('errors.log'))).toBe(false);
  });

  it('leaves out a session that cannot be read', async () => {
    const source = memory({ [MORNING]: { 'notifications.log': `${chat('17', '09:30:00.000', 12, PICNIC, 'a')}\n` }, [EVENING]: { 'notifications.log': 'x\n' } });
    const files = source.files;
    source.files = async (session) => {
      if (session === EVENING) throw new Error('locked');
      return files(session);
    };
    const scan = await scanSource(source);
    expect(scan.sessions).toBe(1);
    expect(scan.byMode.pvp.done).toEqual(['shootout-picnic']);
  });
});
