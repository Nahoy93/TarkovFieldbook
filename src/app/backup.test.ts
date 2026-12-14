// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyProfile, defaultSettings, type SavedState } from '../state/profile.ts';
import { BACKUP_DAYS, backupDue, hasProgress, setReminder, snoozeBackup } from './backup.ts';

const DAY = 86_400_000;
const state = (tasks: Record<string, 'done'>, source?: 'demo'): SavedState => ({
  settings: defaultSettings(),
  profiles: { pvp: { ...emptyProfile(), tasks, ...(source ? { source } : {}) }, pve: emptyProfile(), seasonal: emptyProfile() },
});

beforeEach(() => localStorage.clear());

describe('backup reminder', () => {
  it('waits for progress, starts the clock at first sight and reminds after two weeks', () => {
    const start = Date.UTC(2026, 11, 1);
    expect(backupDue(state({}), start)).toBe(false);
    // The first time it sees progress it only starts the clock.
    expect(backupDue(state({ debut: 'done' }), start)).toBe(false);
    expect(backupDue(state({ debut: 'done' }), start + (BACKUP_DAYS - 1) * DAY)).toBe(false);
    expect(backupDue(state({ debut: 'done' }), start + (BACKUP_DAYS + 1) * DAY)).toBe(true);

    // "Later" waits another two weeks.
    snoozeBackup(start + (BACKUP_DAYS + 1) * DAY);
    expect(backupDue(state({ debut: 'done' }), start + (BACKUP_DAYS + 2) * DAY)).toBe(false);
    expect(backupDue(state({ debut: 'done' }), start + (2 * BACKUP_DAYS + 2) * DAY)).toBe(true);
  });

  it('can be turned off, and does not count the example profile as progress', () => {
    const start = Date.UTC(2026, 11, 1);
    snoozeBackup(start);
    setReminder(false);
    expect(backupDue(state({ debut: 'done' }), start + 30 * DAY)).toBe(false);
    setReminder(true);
    expect(backupDue(state({ debut: 'done' }), start + 30 * DAY)).toBe(true);
    expect(hasProgress(state({ debut: 'done' }, 'demo'))).toBe(false);
  });
});
