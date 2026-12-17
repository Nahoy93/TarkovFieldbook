/**
 * The profile and settings panel: game mode, faction, level and loyalty levels; a backup as a file
 * or as text; getting progress from the game (the log folder, following the game live); language,
 * styles, map quality and where the data comes from.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Credit, useM } from '../App.tsx';
import ChangeList from '../app/ChangeList.tsx';
import { Ico } from '../app/icons.tsx';
import { useLive } from '../app/liveFlag.ts';
import { raiseProfile, startLive, stopLive } from '../app/live.ts';
import { shellSource } from '../app/logSource.ts';
import { canFollow, logHints, scanLogs, scanSource, type LogHints, type LogScan } from '../app/logs.ts';
import { appleDevice, installed, usePwa } from '../app/pwa.ts';
import { demoProfile, useBundle } from '../app/model.ts';
import { href } from '../app/route.ts';
import { copyText } from '../app/safe.ts';
import { Av, Chk, Confirm, Seg, Sheet, Step, Tabs, toast, useUI, type SheetTab } from '../app/ui.tsx';
import { tabPanel } from '../app/tabs.ts';
import { checkForUpdate, loadNewer } from '../app/updates.ts';
import { STORY_CHECKED, STORY_PATCH } from '../data/story.ts';
import { inShell, ShellError, type ShellFolder } from '../desktop/bridge.ts';
import { GAME_EVENTS, useDesktopPrefs } from '../desktop/prefs.ts';
import { changeFolder } from '../desktop/setup.ts';
import { hello, shellFolder, useDesktop, type FolderKind } from '../desktop/state.ts';
import { countOld, tidy, TIDY_DAYS } from '../desktop/tidy.ts';
import { installUpdate, lookForUpdate, TRIES } from '../desktop/update.ts';
import type { GameMode } from '../data/types.ts';
import { marksWithPrerequisites, type TaskMark } from '../domain/quests.ts';
import { num, useFormat } from '../format.ts';
import { BACKUP_DAYS, downloadBackup, keepStorage, lastBackup, reminderOn, savedState as saved, setReminder, storageKept } from '../app/backup.ts';
import { archiveProfile, readArchive, removeArchived, restoreArchived, type ArchivedProfile } from '../state/archive.ts';
import { exportState, LANGS, MAX_LEVEL, MODES, parseImport } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { syncServer } from '../sync/api.ts';
import { THEMES } from '../theme/themes.ts';
import SyncTab from './SyncTab.tsx';

/** The tabs: sharing and sync where the site has a sync server. */
const tabs = (): SheetTab[] => (syncServer() ? ['profile', 'import', 'sync', 'settings'] : ['profile', 'import', 'settings']);
const LANG_NAMES = { sv: 'Svenska', en: 'English' } as const;

export default function SettingsSheet() {
  const { t } = useTranslation();
  const tab = useUI((s) => s.sheet);
  const set = useUI((s) => s.set);
  if (!tab) return null;
  return (
    <Sheet title={t(`settings.tabs.${tab}`)} onClose={() => set({ sheet: false })}>
      <Tabs
        id="settings"
        className="seg tabs"
        label={t('settings.tabsLabel')}
        value={tab}
        onChange={(id) => set({ sheet: id })}
        options={tabs().map((id) => ({ id, label: t(`settings.tabs.${id}`) }))}
      />
      <div {...tabPanel('settings', tab)} className="stack lg">
        {tab === 'profile' && <ProfileTab />}
        {tab === 'import' && <ImportTab />}
        {tab === 'sync' && <SyncTab />}
        {tab === 'settings' && <SettingsTab />}
      </div>
    </Sheet>
  );
}

function ProfileTab() {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const mode = useStore((s) => s.settings.mode);
  const { setMode, setFaction, setLevel, setTraderLevel } = useStore.getState();
  const traders = m.b.data.traders.filter((x) => x.levels.length > 1);
  return (
    <>
      <div className="pmc">
        <span className="av">
          <span className="side-badge">{p.faction ? p.faction.toUpperCase() : 'PMC'}</span>
        </span>
        <div className="who">
          <h3>{t('profile.levelN', { level: p.level })}</h3>
          <span>
            {t('profile.summary', { mode: t(`modes.${mode}`), count: m.counts.done, n: num(m.counts.done) })}
            {p.source === 'demo' ? ` · ${t('profile.fromDemo')}` : p.source === 'logs' ? ` · ${t('profile.fromLogs')}` : ''}
          </span>
        </div>
      </div>

      <div className="sec">
        <span className="lbl">{t('profile.mode')}</span>
        <Seg label={t('profile.mode')} value={mode} onChange={setMode} options={MODES.map((x) => ({ id: x, label: t(`modes.${x}`) }))} />
        <p className="note">
          <Ico n="info" className="sm" />
          {t('settings.modeHelp')}
        </p>
      </div>

      <div className="sec">
        <span className="lbl">{t('profile.factionLevel')}</span>
        <div className="prow">
          <div className="two">
            <Seg
              label={t('profile.faction')}
              value={p.faction ?? 'none'}
              onChange={(f) => setFaction(f === 'none' ? null : f)}
              options={[
                { id: 'usec', label: 'USEC' },
                { id: 'bear', label: 'BEAR' },
                { id: 'none', label: t('profile.both') },
              ]}
            />
            <Step value={p.level} min={1} max={MAX_LEVEL} onChange={setLevel} label={t('profile.level')} />
          </div>
          <input type="range" min={1} max={MAX_LEVEL} value={p.level} onChange={(e) => setLevel(Number(e.target.value))} aria-label={t('profile.level')} />
        </div>
      </div>

      <div className="sec">
        <span className="lbl">{t('profile.traders')}</span>
        <div className="trlist">
          {traders.map((x) => (
            <div className="row" key={x.id}>
              <Av trader={x} />
              <span className="grow">{x.name}</span>
              <Step
                sm
                value={p.traders[x.id] ?? 1}
                min={1}
                max={x.levels.length}
                onChange={(n) => setTraderLevel(x.id, n)}
                label={t('quests.traderLevel', { trader: x.name })}
                format={(n) => `LL${n}`}
              />
            </div>
          ))}
        </div>
      </div>

      <Backup />

      {mode === 'seasonal' && <Seasons />}

      <div className="sec">
        <span className="lbl">{t('profile.startOver')}</span>
        <div className="btns">
          <Confirm
            ask={t('settings.resetConfirm', { mode: t(`modeInText.${mode}`) })}
            onConfirm={() => {
              const before = saved();
              useStore.getState().resetProfile(mode);
              toast({ title: t('profile.resetDone', { mode: t(`modeInText.${mode}`) }), icon: 'trash', undo: () => useStore.getState().replaceState(before) });
            }}
          >
            <Ico n="trash" />
            {t('settings.reset', { mode: t(`modeInText.${mode}`) })}
          </Confirm>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              const before = saved();
              useStore.getState().replaceProfile(demoProfile(m.b.data), mode);
              toast({ title: t('profile.demoLoaded'), sub: t('profile.demoLoadedSub'), icon: 'user', undo: () => useStore.getState().replaceState(before) });
            }}
          >
            {t('profile.loadDemo')}
          </button>
        </div>
      </div>
    </>
  );
}

/**
 * A new season: the seasonal character starts over, and the old progress is kept in an archive in this
 * browser, to look back at or bring back. PvP and PvE are not touched.
 */
function Seasons() {
  const { t } = useTranslation();
  const format = useFormat();
  const current = useStore((s) => s.profiles.seasonal);
  const [list, setList] = useState(() => readArchive().filter((x) => x.mode === 'seasonal'));
  const refresh = () => setList(readArchive().filter((x) => x.mode === 'seasonal'));
  const doneCount = (x: ArchivedProfile) => Object.values(x.profile.tasks).filter((v) => v === 'done').length;

  const start = () => {
    const before = useStore.getState().profiles.seasonal;
    const entry = archiveProfile(before, 'seasonal');
    useStore.getState().resetProfile('seasonal');
    refresh();
    toast({
      title: t('season.started'),
      sub: t('season.startedSub'),
      icon: 'refresh',
      undo: () => {
        removeArchived(entry.id);
        useStore.getState().replaceProfile(before, 'seasonal');
        refresh();
      },
    });
  };

  const bringBack = (x: ArchivedProfile) => {
    const before = useStore.getState().profiles.seasonal;
    // What is played now is kept too, so bringing an old season back loses nothing.
    const kept = Object.keys(before.tasks).length ? archiveProfile(before, 'seasonal') : null;
    removeArchived(x.id);
    useStore.getState().replaceProfile(x.profile, 'seasonal');
    refresh();
    toast({
      title: t('season.restored', { date: format.date(x.at) }),
      icon: 'undo',
      undo: () => {
        if (kept) removeArchived(kept.id);
        restoreArchived(x);
        useStore.getState().replaceProfile(before, 'seasonal');
        refresh();
      },
    });
  };

  const remove = (x: ArchivedProfile) => {
    removeArchived(x.id);
    refresh();
    toast({
      title: t('season.removed'),
      icon: 'trash',
      undo: () => {
        restoreArchived(x);
        refresh();
      },
    });
  };

  return (
    <div className="sec">
      <span className="lbl">{t('season.title')}</span>
      <p className="mut small">{t('season.help')}</p>
      <div className="btns">
        <Confirm ask={t('season.confirm')} onConfirm={start}>
          <Ico n="refresh" />
          {t('season.new')}
        </Confirm>
      </div>
      {list.length > 0 && (
        <ul className="archive" aria-label={t('season.archive')}>
          {list.map((x) => (
            <li key={x.id}>
              <div className="grow">
                <b>{t('season.saved', { date: format.date(x.at) })}</b>
                <small>{t('season.summary', { level: x.profile.level, count: doneCount(x) })}</small>
              </div>
              <Confirm ask={Object.keys(current.tasks).length ? t('season.restoreConfirm') : t('season.restore')} onConfirm={() => bringBack(x)} className="sm">
                {t('season.restore')}
              </Confirm>
              <button type="button" className="btn ghost ic sm" onClick={() => remove(x)} aria-label={t('season.remove')} title={t('season.remove')}>
                <Ico n="trash" className="sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Progress as a file or as text, for another browser or device: every mode and the settings. */
function Backup() {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState('');

  const load = async (text: string) => {
    const before = saved();
    const result = await parseImport(text, before.settings);
    if (!result.ok) {
      toast({ title: t(`settings.importError.${result.error}`), icon: 'alert' });
      return false;
    }
    useStore.getState().replaceState(result.state);
    toast({ title: t('settings.importOk'), icon: 'check', undo: () => useStore.getState().replaceState(before) });
    return true;
  };

  const format = useFormat();
  const [last, setLast] = useState(lastBackup);
  const [remind, setRemind] = useState(reminderOn);
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => {
    void storageKept().then(setKept);
  }, []);
  const download = () => {
    downloadBackup();
    setLast(Date.now());
    void storageKept().then(setKept);
  };

  return (
    <div className="sec">
      <span className="lbl">{t('settings.progress')}</span>
      <p className="mut small">
        {t('settings.storedLocally')} {last ? t('backup.last', { date: format.date(new Date(last).toISOString()) }) : t('backup.never')}
      </p>
      <div className="btns">
        <button type="button" className="btn" onClick={download}>
          <Ico n="download" />
          {t('settings.export')}
        </button>
        <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
          <Ico n="folder" />
          {t('settings.import')}
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={() =>
            copyText(exportState(saved())).then(
              () => toast({ title: t('settings.copied'), sub: t('settings.copiedSub'), icon: 'copy' }),
              () => toast({ title: t('settings.copyFailed'), icon: 'info' }),
            )
          }
        >
          <Ico n="copy" />
          {t('settings.copy')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void file.text().then(load);
            e.target.value = '';
          }}
        />
      </div>
      <label className="trow">
        <Chk
          on={remind}
          label={t('backup.remind', { days: BACKUP_DAYS })}
          onChange={() => {
            setReminder(!remind);
            setRemind(!remind);
          }}
        />
        <span>{t('backup.remind', { days: BACKUP_DAYS })}</span>
      </label>
      {kept === false && (
        <p className="note">
          <Ico n="info" className="sm" />
          <span>
            {t('backup.notKept')}{' '}
            <button type="button" className="lnk" onClick={() => void keepStorage().then(setKept)}>
              {t('backup.keep')}
            </button>
          </span>
        </p>
      )}
      {kept === true && (
        <p className="note">
          <Ico n="check" className="sm" />
          {t('backup.kept')}
        </p>
      )}
      <textarea className="paste" placeholder={t('settings.pastePlaceholder')} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label={t('settings.paste')} />
      {paste.trim() && (
        <div>
          <button type="button" className="btn pri" onClick={() => void load(paste).then((ok) => ok && setPaste(''))}>
            {t('settings.pasteLoad')}
          </button>
        </div>
      )}
    </div>
  );
}

function ImportTab() {
  const { t } = useTranslation();
  const m = useM();
  const mode = useStore((s) => s.settings.mode);
  const live = useLive((s) => s.on);
  const input = useRef<HTMLInputElement>(null);
  const [scan, setScan] = useState<LogScan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [chain, setChain] = useState(true);
  const [target, setTarget] = useState<GameMode>(mode);
  const [liveNote, setLiveNote] = useState('');
  // The Windows app reads the Logs folder its shell knows: nothing to choose, unless it found none.
  const desktop = inShell();
  const logs = useDesktop((d) => d.logs);
  const [progress, setProgress] = useState('');
  useEffect(() => {
    if (desktop) void hello().catch(() => undefined);
  }, [desktop]);
  // The chosen mode's data: its quests' levels and factions differ between modes.
  const targetData = useBundle(target).bundle;
  const targetTasks = useMemo(
    () => (targetData?.mode === target ? new Map(targetData.data.tasks.map((x) => [x.id, x])) : null),
    [targetData, target],
  );
  const hints: LogHints = scan && targetTasks ? logHints(scan.byMode[target].seen, targetTasks, targetData?.data.traders) : { traders: {} };
  const questName = (id: string) => targetTasks?.get(id)?.name ?? id;
  const traderName = (id: string) => targetData?.data.traders.find((x) => x.id === id)?.name ?? id;
  const loyalty = Object.entries(hints.traders).map(([id, { level }]) => `${traderName(id)} LL${level}`);

  useEffect(() => {
    input.current?.setAttribute('webkitdirectory', '');
    input.current?.setAttribute('directory', '');
  }, []);

  const took = (res: LogScan) => {
    setScan(res);
    const best = [...MODES].sort((a, b) => res.byMode[b].done.length - res.byMode[a].done.length)[0];
    if (res.byMode[best].done.length) setTarget(best);
    if (!res.events.length) setError(t('import.noEvents'));
  };

  const read = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    try {
      took(await scanLogs(files));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // The Windows app: every session of the game's Logs folder, read through the shell.
  const readShell = async () => {
    setBusy(true);
    setError('');
    setProgress('');
    try {
      const known = await shellFolder('logs');
      if (!known?.there) setError(t('desktop.noLogs'));
      else took(await scanSource(shellSource(known.name ?? 'Logs'), (done, total) => setProgress(t('desktop.progress', { done, total }))));
    } catch {
      setError(t('desktop.readFailed'));
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  const chooseLogs = async () => {
    setError('');
    try {
      await changeFolder('logs');
    } catch {
      setError(t('desktop.pickFailed'));
    }
  };

  const apply = () => {
    if (!scan) return;
    const st = useStore.getState();
    const before = saved();
    const profile = st.profiles[target];
    const res = scan.byMode[target];
    const tasks = targetData?.mode === target ? targetData.data.tasks : m.tasks;
    let marks: Record<string, TaskMark> = {};
    if (chain) for (const id of res.done) marks = { ...marks, ...marksWithPrerequisites(id, tasks, { ...profile.tasks, ...marks }) };
    // A started quest needs what came before it done, but is not done itself.
    if (chain)
      for (const id of res.active) {
        const before = marksWithPrerequisites(id, tasks, { ...profile.tasks, ...marks });
        delete before[id];
        marks = { ...marks, ...before };
      }
    for (const id of res.done) marks[id] = 'done';
    for (const id of res.failed) marks[id] = 'failed';
    const tasksAfter = { ...profile.tasks, ...marks };
    const started = { ...profile.started };
    for (const id of res.active) if (!tasksAfter[id]) started[id] = true;
    for (const id of Object.keys(started)) if (tasksAfter[id]) delete started[id];
    const newlyStarted = res.active.filter((id) => started[id] && !profile.started[id]).length;
    const account = scan.accounts.find((a) => a.mode === target)?.id ?? scan.accounts[0]?.id;
    // Level and loyalty only go up: the log gives the lowest they can be.
    const { profile: next, changes } = raiseProfile(
      { ...profile, tasks: tasksAfter, started, source: 'logs', accountId: account ?? profile.accountId },
      hints,
      { quest: questName, trader: traderName },
    );
    st.setMode(target);
    st.replaceProfile(next, target);
    const updated = Object.keys(marks).length + newlyStarted;
    toast({
      title: t('import.updated', { count: updated, n: num(updated) }),
      sub: [
        t('import.updatedSub', { mode: t(`modes.${target}`), done: res.done.length, failed: res.failed.length, started: res.active.filter((id) => started[id]).length }),
        ...changes.map((c) => c.short),
      ].join(' · '),
      icon: 'download',
      undo: () => useStore.getState().replaceState(before),
    });
    setScan(null);
  };

  const follow = async () => {
    setLiveNote('');
    try {
      await startLive();
      setLiveNote(t('import.following'));
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      setLiveNote(name === 'AbortError' ? t('import.noFolder') : name === 'NotFoundError' ? t('desktop.noLogs') : t('import.followFailed'));
    }
  };

  return (
    <>
      <p className="mut">{t('import.intro')}</p>

      <div className="imp">
        <div className="impbox">
          <span className="ii">
            <Ico n="folder" />
          </span>
          <div className="grow">
            <b>{t('import.logsTitle')}</b>
            {desktop ? (
              <>
                <p>
                  {t('import.logsText')} {logs?.path ? <code>{logs.path}</code> : t('desktop.notFound')}
                </p>
                <div className="btns">
                  <button type="button" className="btn pri" onClick={() => void readShell()} disabled={busy || !logs?.there}>
                    <Ico n="folder" />
                    {busy ? progress || t('import.reading') : t('desktop.readLogs')}
                  </button>
                  <button type="button" className={logs?.there ? 'btn ghost' : 'btn'} onClick={() => void chooseLogs()} disabled={busy}>
                    {t(logs?.path ? 'desktop.change' : 'import.chooseFolder')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  {t('import.logsText')} <code>C:\Battlestate Games\Escape from Tarkov\Logs</code>
                </p>
                <div className="btns">
                  <button type="button" className="btn pri" onClick={() => input.current?.click()} disabled={busy}>
                    <Ico n="folder" />
                    {busy ? t('import.reading') : t('import.chooseFolder')}
                  </button>
                </div>
                <input ref={input} type="file" multiple hidden onChange={(e) => void read(e.target.files)} />
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="warnbox" role="alert">
            <Ico n="alert" />
            <span>{error}</span>
          </div>
        )}

        {scan && scan.events.length > 0 && (
          <div className="found impres">
            <b>{t('import.found', { count: scan.sessions })}</b>
            <div className="nums">
              {MODES.filter((g) => scan.byMode[g].done.length || scan.byMode[g].failed.length).map((g) => (
                <div key={g}>
                  <b>{scan.byMode[g].done.length}</b>
                  <span>{t('import.doneIn', { mode: t(`modes.${g}`) })}</span>
                </div>
              ))}
              <div>
                <b>{scan.accounts.length}</b>
                <span>{t('import.accounts', { count: scan.accounts.length })}</span>
              </div>
            </div>
            {scan.unknown > 0 && <span className="mut small">{t('import.unknown', { count: scan.unknown })}</span>}
            {scan.older > 0 && <span className="mut small">{t('import.older', { count: scan.older })}</span>}
            <span className="mut small">{t('import.covers', { first: scan.first?.slice(0, 10), last: scan.last?.slice(0, 10) })}</span>
            <Seg label={t('profile.mode')} value={target} onChange={setTarget} options={MODES.map((x) => ({ id: x, label: t(`modes.${x}`) }))} />
            {targetTasks && (
              <div className="hints">
                <span>
                  {hints.faction
                    ? t('import.faction', { side: hints.faction.side.toUpperCase(), quest: questName(hints.faction.taskId) })
                    : t('import.noFaction')}
                </span>
                {hints.level && (
                  <span>
                    {hints.level.trader
                      ? t('import.levelByTrader', {
                          level: hints.level.min,
                          quest: questName(hints.level.taskId),
                          trader: traderName(hints.level.trader.id),
                          ll: hints.level.trader.level,
                        })
                      : t('import.level', { level: hints.level.min, quest: questName(hints.level.taskId) })}
                  </span>
                )}
                {loyalty.length > 0 && <span>{t('import.traders', { list: loyalty.join(' · ') })}</span>}
                <span className="mut small">{t('import.hintsNote')}</span>
              </div>
            )}
            <button type="button" className="tgl" role="switch" aria-checked={chain} onClick={() => setChain(!chain)}>
              <i />
              {t('import.chain')}
            </button>
            <div>
              <button type="button" className="btn pri" onClick={apply}>
                <Ico n="check" />
                {t('import.apply')}
              </button>
            </div>
          </div>
        )}

        <div className="impbox">
          <span className="ii">
            <Ico n="live" />
          </span>
          <div className="grow">
            <b>{t('import.liveTitle')}</b>
            <p>{t('import.liveText')}</p>
            <div className="btns">
              {live ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    stopLive();
                    setLiveNote('');
                  }}
                >
                  {t('import.stop')}
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => void follow()} disabled={!canFollow() || (desktop && !logs?.there)}>
                  <Ico n="play" />
                  {canFollow() ? t('import.start') : t('import.needsChrome')}
                </button>
              )}
            </div>
            {(liveNote || live) && (
              <p className="note" role="status">
                {liveNote || t('import.following')}
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function SettingsTab() {
  const { t } = useTranslation();
  const m = useM();
  const format = useFormat();
  const settings = useStore((s) => s.settings);
  const { setLang, setTheme, setQuality, setOnboarded } = useStore.getState();
  const set = useUI((x) => x.set);
  const install = usePwa((x) => x.install);
  const desktop = inShell();
  const meta = m.b.data.meta;
  const failed = Object.entries(meta.parts)
    .filter(([, status]) => !status.startsWith('ok'))
    .map(([name]) => name);
  return (
    <>
      <div className="sec">
        <span className="lbl">{t('settings.language')}</span>
        <Seg label={t('settings.language')} value={settings.lang} onChange={setLang} options={LANGS.map((l) => ({ id: l, label: LANG_NAMES[l] }))} />
      </div>
      <div className="sec">
        <span className="lbl">{t('settings.theme')}</span>
        <div className="themes" role="group" aria-label={t('settings.theme')}>
          {THEMES.map((id) => (
            <button key={id} type="button" className="theme" aria-pressed={settings.theme === id} onClick={() => setTheme(id)}>
              <span className="sw" data-theme={id} aria-hidden="true">
                <i style={{ background: 'var(--bg)' }} />
                <i style={{ background: 'var(--panel2)' }} />
                <i style={{ background: 'var(--accent)' }} />
                <i style={{ background: 'var(--okc)' }} />
              </span>
              <span>{t(`themes.${id}.name`)}</span>
            </button>
          ))}
        </div>
        <p className="note">{t(`themes.${settings.theme}.desc`)}</p>
      </div>
      <div className="sec">
        <span className="lbl">{t('settings.quality')}</span>
        <Seg
          label={t('settings.quality')}
          value={settings.quality}
          onChange={setQuality}
          options={[
            { id: 'fast', label: t('settings.qualityFast') },
            { id: 'sharp', label: t('settings.qualitySharp') },
          ]}
        />
        <p className="note">
          <Ico n="info" className="sm" />
          {t('settings.qualityHelp')}
        </p>
      </div>
      <div className="sec">
        <span className="lbl">{t('settings.help')}</span>
        <div className="btns">
          <button
            type="button"
            className="btn"
            onClick={() => {
              set({ sheet: false });
              setOnboarded(false);
            }}
          >
            <Ico n="play" />
            {t('settings.showIntro')}
          </button>
          <button type="button" className="btn ghost" onClick={() => set({ sheet: false, tour: true })}>
            <Ico n="sparkle" />
            {t('settings.showNews')}
          </button>
          <button type="button" className="btn ghost" onClick={() => set({ sheet: false, keys: true })}>
            <Ico n="keyboard" />
            {t('nav.keysTitle')}
          </button>
          {install && !desktop && (
            <button type="button" className="btn ghost" onClick={() => void install()}>
              <Ico n="download" />
              {t('settings.install')}
            </button>
          )}
        </div>
        {desktop ? null : installed() ? (
          <p className="note">{t('settings.installed')}</p>
        ) : (
          !install && (
            <p className="note">
              <Ico n="info" className="sm" />
              {appleDevice() ? t('settings.installApple') : t('settings.installOther')}
            </p>
          )
        )}
      </div>
      {desktop ? <DesktopApp /> : <GetDesktopApp />}
      <div className="sec">
        <span className="lbl">{t('settings.data')}</span>
        <p className="note">
          {t('settings.source')}: {meta.source === 'fixtures' ? t('settings.sample') : t('settings.sourceWiki')} ·{' '}
          {t('settings.fetched', { date: format.date(meta.fetchedAt) })}
        </p>
        <p className="note">{t('settings.counts', meta.counts)}</p>
        {failed.length > 0 && <p className="note warn">{t('settings.partsFailed', { parts: failed.join(', ') })}</p>}
        <CheckUpdate />
        {meta.changes && (
          <details className="newdata">
            <summary>{t('changes.settings')}</summary>
            {meta.changes.length ? <ChangeList changes={meta.changes} /> : <p className="mut">{t('changes.none')}</p>}
          </details>
        )}
        <Checked />
        <Credit />
      </div>
    </>
  );
}

/** Where the Windows app can be had: the newest release on GitHub. */
const DESKTOP_APP = 'https://github.com/Nahoy93/TarkovFieldbook/releases/latest';

/** In a browser on Windows: there is an app that follows the game also when it is behind it. */
function GetDesktopApp() {
  const { t } = useTranslation();
  if (!/Windows/.test(navigator.userAgent)) return null;
  return (
    <div className="sec">
      <span className="lbl">{t('desktop.title')}</span>
      <p className="note">{t('desktop.get')}</p>
      <div className="btns">
        <a className="btn" href={DESKTOP_APP} target="_blank" rel="noreferrer">
          <Ico n="download" />
          {t('desktop.download')}
        </a>
      </div>
    </div>
  );
}

/**
 * The program's version and a newer one when it is out, to install now; and whether new versions
 * install by themselves. A program built without the key its updates are signed with says where
 * new versions are instead.
 */
function AppVersion() {
  const { t } = useTranslation();
  const version = useDesktop((d) => d.version);
  const updates = useDesktop((d) => d.updates);
  const newer = useDesktop((d) => d.newer);
  const tried = useDesktop((d) => d.tried);
  const updating = useDesktop((d) => d.updating);
  const auto = useDesktopPrefs((p) => p.autoUpdate);
  const [busy, setBusy] = useState(false);
  if (!version) return <p className="note">{t('app.loading')}</p>;
  const look = async () => {
    setBusy(true);
    const found = await lookForUpdate();
    setBusy(false);
    if (found === 'newest') toast({ title: t('desktop.update.newest'), icon: 'check' });
    else if (found === 'failed') toast({ title: t('desktop.update.lookFailed'), icon: 'info' });
  };
  // It did not take by itself: the player can start it here, or get the installer by hand.
  const stuck = updates && !!newer && tried >= TRIES;
  return (
    <div className="appver">
      <p className="note">{t('desktop.version', { version })}</p>
      {!updates && <p className="mut small">{t('desktop.update.off')}</p>}
      {updates && newer && (
        <p className="note" role="status">
          <Ico n="download" className="sm" />
          {t(updating === 'installing' ? 'desktop.update.installing' : 'desktop.update.ready', { version: newer })}
        </p>
      )}
      {stuck && <p className="mut small">{t('desktop.update.stuck')}</p>}
      <div className="btns">
        {updates && newer && (
          <button type="button" className="btn sm" onClick={() => void installUpdate()} disabled={updating !== 'no'}>
            <Ico n="download" className="sm" />
            {t('desktop.update.install')}
          </button>
        )}
        {updates && !newer && (
          <button type="button" className="btn ghost sm" onClick={() => void look()} disabled={busy}>
            <Ico n="refresh" className="sm" />
            {busy ? t('desktop.update.looking') : t('desktop.update.look')}
          </button>
        )}
        {(!updates || stuck) && (
          <a className="btn ghost sm" href={DESKTOP_APP} target="_blank" rel="noreferrer">
            <Ico n="download" className="sm" />
            {t('desktop.download')}
          </a>
        )}
      </div>
      {updates && (
        <>
          <button type="button" className="tgl" role="switch" aria-checked={auto} onClick={() => useDesktopPrefs.setState({ autoUpdate: !auto })}>
            <i />
            {t('desktop.update.auto')}
          </button>
          <p className="mut small">{t('desktop.update.autoHelp')}</p>
        </>
      )}
    </div>
  );
}

/** The Windows app: its version, and the game's two folders as its shell found them or the player chose them. */
function DesktopApp() {
  const { t } = useTranslation();
  const logs = useDesktop((d) => d.logs);
  const shots = useDesktop((d) => d.shots);
  useEffect(() => {
    void hello().catch(() => undefined);
  }, []);
  const change = (kind: FolderKind, forget: boolean) => void changeFolder(kind, forget).catch(() => toast({ title: t('desktop.pickFailed'), icon: 'alert' }));
  const row = (kind: FolderKind, folder: ShellFolder | null) => (
    <div className="deskrow">
      <b>{t(`desktop.${kind}`)}</b>
      {folder?.path ? <code>{folder.path}</code> : <span className="mut">{t('desktop.notFound')}</span>}
      <span className="mut small">
        {!folder?.path
          ? t(kind === 'logs' ? 'desktop.noLogs' : 'desktop.noShots')
          : [
              t(folder.chosen ? 'desktop.chosen' : 'desktop.found'),
              !folder.there && t(kind === 'logs' ? 'desktop.gone' : 'desktop.notYet'),
              folder.there && folder.sessions !== null && t('desktop.sessions', { count: folder.sessions }),
            ]
              .filter(Boolean)
              .join(' · ')}
      </span>
      <div className="btns">
        <button type="button" className="btn ghost sm" onClick={() => change(kind, false)}>
          <Ico n="folder" className="sm" />
          {t(folder?.path ? 'desktop.change' : 'import.chooseFolder')}
        </button>
        {folder?.chosen && (
          <button type="button" className="btn ghost sm" onClick={() => change(kind, true)}>
            {t('desktop.findAgain')}
          </button>
        )}
      </div>
    </div>
  );
  return (
    <>
      <div className="sec">
        <span className="lbl">{t('desktop.title')}</span>
        <AppVersion />
        {row('logs', logs)}
        {row('shots', shots)}
        <p className="note">
          <Ico n="info" className="sm" />
          {t('desktop.safe')}
        </p>
      </div>
      <WhileFollowing />
      <OldShots />
    </>
  );
}

/**
 * Old screenshots with a position in their name: kept (as long as the player chooses nothing), or
 * moved to the recycle bin when they are older than the days chosen. Before the first ones go, the
 * app says how many they are and asks.
 */
function OldShots() {
  const { t } = useTranslation();
  const days = useDesktopPrefs((p) => p.tidyDays);
  const [ask, setAsk] = useState<{ days: number; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  // The list is made anew when the app itself puts it back to what it was: a web view may otherwise
  // not tell of the same entry chosen a second time.
  const [list, setList] = useState(0);
  const back = () => {
    setAsk(null);
    setList((n) => n + 1);
  };
  const failed = () => {
    back();
    toast({ title: t('desktop.tidy.failed'), icon: 'alert' });
  };
  const choose = async (next: number) => {
    setAsk(null);
    if (next === 0) return useDesktopPrefs.setState({ tidyDays: 0 });
    setBusy(true);
    try {
      const count = await countOld(next);
      if (count > 0) return setAsk({ days: next, count });
      useDesktopPrefs.setState({ tidyDays: next });
      toast({ title: t('desktop.tidy.none'), icon: 'check' });
    } catch (e) {
      // No Screenshots folder yet (the game makes it with the first screenshot): nothing to count.
      if (e instanceof ShellError && e.code === 'no-folder') useDesktopPrefs.setState({ tidyDays: next });
      else failed();
    } finally {
      setBusy(false);
    }
  };
  const move = async () => {
    if (!ask) return;
    setAsk(null);
    useDesktopPrefs.setState({ tidyDays: ask.days });
    setBusy(true);
    try {
      const done = await tidy(ask.days);
      if (done.moved < done.found) toast({ title: t('desktop.tidy.left', { count: done.found - done.moved }), icon: 'info' });
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };
  const choices = [...new Set([...TIDY_DAYS, days])].filter((d) => d > 0).sort((a, b) => a - b);
  return (
    <div className="sec">
      <span className="lbl">{t('desktop.tidy.title')}</span>
      <label className="tidyrow">
        <span>{t('desktop.tidy.label')}</span>
        <select key={list} className="sel" value={ask?.days ?? days} disabled={busy} onChange={(e) => void choose(Number(e.target.value))}>
          <option value={0}>{t('desktop.tidy.never')}</option>
          {choices.map((d) => (
            <option key={d} value={d}>
              {t('desktop.tidy.days', { count: d })}
            </option>
          ))}
        </select>
      </label>
      {ask && (
        <div className="tidyask" role="status">
          <span>{t('desktop.tidy.ask', { count: ask.count, days: t('desktop.tidy.days', { count: ask.days }) })}</span>
          <div className="btns">
            <button type="button" className="btn sm" onClick={() => void move()}>
              {t('desktop.tidy.yes')}
            </button>
            <button type="button" className="btn ghost sm" onClick={back}>
              {t('desktop.tidy.no')}
            </button>
          </div>
        </div>
      )}
      <p className="mut small">{t('desktop.tidy.help')}</p>
    </div>
  );
}

/**
 * What the Windows app does while it follows the game: shows the raid's map and game mode by
 * themselves, and tells of the game's events with Windows notifications, each kind on or off.
 */
function WhileFollowing() {
  const { t } = useTranslation();
  const m = useM();
  const prefs = useDesktopPrefs();
  const live = useLive((s) => s.on);
  const named = Object.entries(prefs.maps);
  const forget = (location: string) => useDesktopPrefs.setState({ maps: Object.fromEntries(named.filter(([name]) => name !== location)) });
  return (
    <div className="sec">
      <span className="lbl">{t('desktop.whileTitle')}</span>
      {!live && (
        <p className="note">
          <Ico n="info" className="sm" />
          {t('desktop.whileOff')}
        </p>
      )}
      <button type="button" className="tgl" role="switch" aria-checked={prefs.followRaid} onClick={() => useDesktopPrefs.setState({ followRaid: !prefs.followRaid })}>
        <i />
        {t('desktop.followRaid')}
      </button>
      <p className="mut small">{t('desktop.followRaidHelp')}</p>
      {named.length > 0 && (
        <ul className="named" aria-label={t('desktop.named')}>
          {named.map(([location, mapId]) => (
            <li key={location}>
              <span className="grow">
                <code>{location}</code> {mapId ? (m.map.get(mapId)?.name ?? mapId) : t('raid.askNone')}
              </span>
              <button type="button" className="btn ghost sm" onClick={() => forget(location)}>
                {t('desktop.forget')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <span className="lbl">{t('desktop.notifyTitle')}</span>
      {GAME_EVENTS.map((event) => (
        <button
          key={event}
          type="button"
          className="tgl"
          role="switch"
          aria-checked={prefs.notify[event]}
          onClick={() => useDesktopPrefs.setState({ notify: { ...prefs.notify, [event]: !prefs.notify[event] } })}
        >
          <i />
          {t(`desktop.notify.${event}`)}
        </button>
      ))}
      <p className="mut small">{t('desktop.notifyHelp')}</p>
    </div>
  );
}

/** Looks for a newer build of the site (new data every night) now, and loads it if there is one. */
function CheckUpdate() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    const found = await checkForUpdate();
    setBusy(false);
    if (found === 'newer') loadNewer();
    else if (found === 'current') toast({ title: t('settings.upToDate'), icon: 'check' });
    else toast({ title: t('settings.checkFailed'), icon: 'info' });
  };
  return (
    <div className="btns">
      <button type="button" className="btn ghost sm" onClick={() => void check()} disabled={busy}>
        <Ico n="refresh" className="sm" />
        {busy ? t('settings.checking') : t('settings.checkUpdate')}
      </button>
    </div>
  );
}

/** When the data written by hand was last checked against the game and the wiki. */
function Checked() {
  const { t } = useTranslation();
  const m = useM();
  const format = useFormat();
  const checked = m.b.maps.checked;
  return (
    <div className="checked">
      <span className="mut small">{t('settings.checked')}</span>
      <ul>
        <li>
          <a href={href('story')}>{t('settings.checkedStory', { date: format.day(STORY_CHECKED), patch: STORY_PATCH })}</a>
        </li>
        {checked?.guidePlaces && <li>{t('settings.checkedGuide', { date: format.day(checked.guidePlaces) })}</li>}
        {Object.entries(checked?.caches ?? {}).map(([mapId, date]) => (
          <li key={mapId}>{t('settings.checkedCaches', { map: m.mapName(mapId) ?? mapId, date: format.day(date) })}</li>
        ))}
      </ul>
    </div>
  );
}
