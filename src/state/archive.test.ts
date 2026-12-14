// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ARCHIVE_KEY, archiveProfile, readArchive, removeArchived, restoreArchived, sanitizeArchive } from './archive.ts';
import { emptyProfile } from './profile.ts';

const played = (level: number) => ({ ...emptyProfile(), level, tasks: { debut: 'done' as const } });

beforeEach(() => localStorage.clear());

describe('season archive', () => {
  it('keeps an archived season, newest first, and removes and restores it', () => {
    const first = archiveProfile(played(20), 'seasonal', new Date('2026-08-01T10:00:00Z'));
    const second = archiveProfile(played(35), 'seasonal', new Date('2026-12-20T10:00:00Z'));
    expect(readArchive().map((x) => x.profile.level)).toEqual([35, 20]);
    expect(first.id).toMatch(/^seasonal-/);

    removeArchived(second.id);
    expect(readArchive().map((x) => x.id)).toEqual([first.id]);
    restoreArchived(second);
    expect(readArchive().map((x) => x.id)).toEqual([second.id, first.id]);
    // Restoring twice does not make two of it.
    restoreArchived(second);
    expect(readArchive()).toHaveLength(2);
  });

  it('keeps at most twelve seasons', () => {
    for (let i = 0; i < 14; i++) archiveProfile(played(i + 1), 'seasonal', new Date(Date.UTC(2026, 0, 1 + i)));
    const list = readArchive();
    expect(list).toHaveLength(12);
    expect(list[0].profile.level).toBe(14);
  });

  it('drops broken entries and cleans the profiles of the rest', () => {
    const list = sanitizeArchive([
      { id: 'seasonal-1', mode: 'seasonal', at: '2026-08-01T10:00:00Z', profile: { level: 500, tasks: { a: 'done', b: 'nonsense' } } },
      { id: '<script>', mode: 'seasonal', at: '2026-08-01T10:00:00Z', profile: {} },
      { id: 'pvp-1', mode: 'arena', at: '2026-08-01T10:00:00Z', profile: {} },
      { id: 'pvp-2', mode: 'pvp', at: 'yesterday', profile: {} },
      'nonsense',
    ]);
    expect(list).toHaveLength(1);
    expect(list[0].profile).toMatchObject({ level: 79, tasks: { a: 'done' } });
    expect(sanitizeArchive({ not: 'a list' })).toEqual([]);

    localStorage.setItem(ARCHIVE_KEY, '{broken json');
    expect(readArchive()).toEqual([]);
  });
});
