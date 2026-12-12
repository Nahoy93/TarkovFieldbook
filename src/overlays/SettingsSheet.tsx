/**
 * The profile and settings panel: game mode, faction, level and loyalty levels; a backup as a file
 * or as text; getting progress from the game (the log folder, following the game live); language,
 * styles, map quality and where the data comes from.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Credit, useM } from '../App.tsx';
import { Ico } from '../app/icons.tsx';
import { useLive } from '../app/liveFlag.ts';
import { raiseProfile, startLive, stopLive } from '../app/live.ts';
import { canFollow, logHints, scanLogs, type LogHints, type LogScan } from '../app/logs.ts';
import { demoProfile, useBundle } from '../app/model.ts';
import { copyText } from '../app/safe.ts';
import { Av, Confirm, Seg, Sheet, Step, toast, useUI, type SheetTab } from '../app/ui.tsx';
import type { GameMode } from '../data/types.ts';
import { marksWithPrerequisites, type TaskMark } from '../domain/quests.ts';
import { num, useFormat } from '../format.ts';
import { exportState, LANGS, MAX_LEVEL, MODES, parseImport, type SavedState } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { THEMES } from '../theme/themes.ts';

const TABS: SheetTab[] = ['profile', 'import', 'settings'];
const LANG_NAMES = { sv: 'Svenska', en: 'English' } as const;

const saved = (): SavedState => {
  const { settings, profiles } = useStore.getState();
  return { settings, profiles };
};

export default function SettingsSheet() {
  const { t } = useTranslation();
  const tab = useUI((s) => s.sheet);
  const set = useUI((s) => s.set);
  if (!tab) return null;
  return (
    <Sheet title={t(`settings.tabs.${tab}`)} onClose={() => set({ sheet: false })}>
      <div className="seg tabs" role="tablist" aria-label={t('settings.tabsLabel')}>
        {TABS.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} aria-pressed={tab === id} onClick={() => set({ sheet: id })}>
            {t(`settings.tabs.${id}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="stack lg">
        {tab === 'profile' && <ProfileTab />}
        {tab === 'import' && <ImportTab />}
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

  const download = () => {
    const blob = new Blob([exportState(saved())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarkovfieldbook-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="sec">
      <span className="lbl">{t('settings.progress')}</span>
      <p className="mut small">{t('settings.storedLocally')}</p>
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

  const read = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    try {
      const res = await scanLogs(files);
      setScan(res);
      const best = [...MODES].sort((a, b) => res.byMode[b].done.length - res.byMode[a].done.length)[0];
      if (res.byMode[best].done.length) setTarget(best);
      if (!res.events.length) setError(t('import.noEvents'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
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
    for (const id of res.done) marks[id] = 'done';
    for (const id of res.failed) marks[id] = 'failed';
    const account = scan.accounts.find((a) => a.mode === target)?.id ?? scan.accounts[0]?.id;
    // Level and loyalty only go up: the log gives the lowest they can be.
    const { profile: next, changes } = raiseProfile(
      { ...profile, tasks: { ...profile.tasks, ...marks }, source: 'logs', accountId: account ?? profile.accountId },
      hints,
      { quest: questName, trader: traderName },
    );
    st.setMode(target);
    st.replaceProfile(next, target);
    toast({
      title: t('import.updated', { count: Object.keys(marks).length, n: num(Object.keys(marks).length) }),
      sub: [t('import.updatedSub', { mode: t(`modes.${target}`), done: res.done.length, failed: res.failed.length }), ...changes.map((c) => c.short)].join(' · '),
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
      setLiveNote(e instanceof Error && e.name === 'AbortError' ? t('import.noFolder') : t('import.followFailed'));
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
                <button type="button" className="btn" onClick={() => void follow()} disabled={!canFollow()}>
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
        </div>
      </div>
      <div className="sec">
        <span className="lbl">{t('settings.data')}</span>
        <p className="note">
          {t('settings.source')}: {meta.source === 'fixtures' ? t('settings.sample') : t('settings.sourceWiki')} ·{' '}
          {t('settings.fetched', { date: format.date(meta.fetchedAt) })}
        </p>
        <p className="note">{t('settings.counts', meta.counts)}</p>
        {failed.length > 0 && <p className="note warn">{t('settings.partsFailed', { parts: failed.join(', ') })}</p>}
        <Credit />
      </div>
    </>
  );
}
