/**
 * The first visit: start from an example profile, set up your own in three steps (mode and faction,
 * level, how far each trader's quests have come), or get progress from the game. Shown again from
 * the settings, it can be skipped, and replacing a profile can be undone.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo, useM } from '../App.tsx';
import { Ico } from '../app/icons.tsx';
import { demoProfile } from '../app/model.ts';
import { markNewsSeen } from '../app/news.ts';
import { Av, Seg, toast, useUI } from '../app/ui.tsx';
import type { Faction, GameMode } from '../data/types.ts';
import { computeTaskStates, isForFaction, marksWithPrerequisites, sortTasks, type TaskMark } from '../domain/quests.ts';
import { num } from '../format.ts';
import { emptyProfile, LANGS, MAX_LEVEL, MODES, type Profile } from '../state/profile.ts';
import { useStore } from '../state/store.ts';

const MAIN_TRADERS = ['prapor', 'therapist', 'skier', 'peacekeeper', 'mechanic', 'ragman', 'jaeger'];
const LANG_NAMES = { sv: 'Svenska', en: 'English' } as const;

/** Whether a profile holds anything a player would miss. */
const hasProgress = (p: Profile) =>
  Object.keys(p.tasks).length > 0 || Object.keys(p.hideout).length > 0 || Object.keys(p.items).length > 0 || p.level > 1;

export default function Onboarding() {
  const { t } = useTranslation();
  const m = useM();
  const lang = useStore((s) => s.settings.lang);
  const current = useStore((s) => s.settings.mode);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<GameMode>(current);
  const [faction, setFaction] = useState<Faction>(m.profile.faction ?? 'usec');
  const [level, setLevel] = useState(m.profile.level > 1 ? m.profile.level : 15);
  const [last, setLast] = useState<Record<string, string>>({});

  const chains = useMemo(() => {
    const tasks = sortTasks(
      m.b.data.tasks.filter((x) => isForFaction(x, faction)),
      m.b.data.traders,
    );
    return MAIN_TRADERS.map((id) => ({ trader: m.trader.get(id), tasks: tasks.filter((x) => x.traderId === id) })).filter(
      (c) => c.trader && c.tasks.length,
    );
  }, [m, faction]);

  const marks = useMemo(() => {
    let tasks: Record<string, TaskMark> = {};
    for (const id of Object.values(last)) if (id) tasks = { ...tasks, ...marksWithPrerequisites(id, m.b.data.tasks, tasks) };
    return tasks;
  }, [last, m]);
  const open = useMemo(() => {
    const states = computeTaskStates(m.tasks, { faction, level, tasks: marks, traders: {} });
    return [...states.values()].filter((s) => s.status === 'available').length;
  }, [marks, m, faction, level]);

  const finish = (how: 'demo' | 'own' | 'import' | 'skip') => {
    const st = useStore.getState();
    const before = { settings: st.settings, profiles: st.profiles };
    const target = how === 'own' ? mode : st.settings.mode;
    const replaced = how === 'demo' || how === 'own';
    if (how === 'demo') st.replaceProfile(demoProfile(m.b.data), target);
    if (how === 'own') {
      st.setMode(target);
      st.replaceProfile({ ...emptyProfile(), faction, level, tasks: marks }, target);
    }
    st.setOnboarded(true);
    markNewsSeen();
    if (replaced && hasProgress(before.profiles[target]))
      toast({ title: t('onboarding.replaced'), icon: 'user', undo: () => useStore.getState().replaceState({ ...before, settings: { ...before.settings, onboarded: true } }) });
    if (how === 'import') useUI.getState().set({ sheet: 'import' });
  };

  return (
    <div className="onb" role="dialog" aria-modal="true" aria-label={t('onboarding.label')}>
      <div className="onbcard">
        <div className="hd">
          <div className="onbtop">
            {step > 0 ? (
              <div className="steps" role="img" aria-label={t('onboarding.stepOf', { step })}>
                {[1, 2, 3].map((i) => (
                  <i key={i} className={i <= step ? 'on' : ''} />
                ))}
              </div>
            ) : (
              <div className="brand">
                <span className="lg">
                  <Logo />
                </span>
                <span className="mark">TarkovFieldbook</span>
              </div>
            )}
            <span className="grow" />
            <Seg
              label={t('settings.language')}
              value={lang}
              onChange={(l) => useStore.getState().setLang(l)}
              options={LANGS.map((l) => ({ id: l, label: LANG_NAMES[l] }))}
            />
          </div>
          {step === 0 && (
            <>
              <h2>{t('onboarding.title')}</h2>
              <p className="lead">
                {t('onboarding.lead', { tasks: num(m.b.data.tasks.length), maps: m.b.data.maps.length, stations: m.b.data.hideout.length })}
              </p>
            </>
          )}
          {step === 1 && <h2>{t('onboarding.modeTitle')}</h2>}
          {step === 2 && <h2>{t('onboarding.levelTitle')}</h2>}
          {step === 3 && <h2>{t('onboarding.progressTitle')}</h2>}
        </div>
        <div className="ob">
          {step === 0 && (
            <div className="start">
              <button type="button" className="choice" onClick={() => finish('demo')}>
                <Ico n="sparkle" />
                <b>{t('onboarding.explore')}</b>
                <span>{t('onboarding.exploreText')}</span>
              </button>
              <button type="button" className="choice" onClick={() => setStep(1)}>
                <Ico n="user" />
                <b>{t('onboarding.own')}</b>
                <span>{t('onboarding.ownText')}</span>
              </button>
              <button type="button" className="choice" onClick={() => finish('import')}>
                <Ico n="download" />
                <b>{t('onboarding.import')}</b>
                <span>{t('onboarding.importText')}</span>
              </button>
            </div>
          )}
          {step === 1 && (
            <>
              <div className="choices" role="group" aria-label={t('profile.mode')}>
                {MODES.map((id) => (
                  <button key={id} type="button" className="choice" aria-pressed={mode === id} onClick={() => setMode(id)}>
                    <b>{t(`modes.${id}`)}</b>
                    <span>{t(`onboarding.modeText.${id}`)}</span>
                  </button>
                ))}
              </div>
              <div className="choices" role="group" aria-label={t('profile.faction')}>
                {(['usec', 'bear'] as Faction[]).map((f) => (
                  <button key={f} type="button" className="choice" aria-pressed={faction === f} onClick={() => setFaction(f)}>
                    <b className="side-badge big">{f.toUpperCase()}</b>
                    <span>{t('onboarding.factionText', { faction: f.toUpperCase() })}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 2 && (
            <div className="lvlpick">
              <input type="range" min={1} max={MAX_LEVEL} value={level} onChange={(e) => setLevel(Number(e.target.value))} aria-label={t('profile.level')} />
              <output>{level}</output>
            </div>
          )}
          {step === 3 && (
            <>
              <p className="mut">{t('onboarding.progressHint')}</p>
              <div className="chain-pick">
                {chains.map((c) => (
                  <label key={c.trader!.id}>
                    <Av trader={c.trader} />
                    <span className="grow">
                      <b>{c.trader!.name}</b>
                      <select className="sel" value={last[c.trader!.id] ?? ''} onChange={(e) => setLast({ ...last, [c.trader!.id]: e.target.value })}>
                        <option value="">{t('onboarding.none')}</option>
                        {c.tasks.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </span>
                  </label>
                ))}
              </div>
              <p className="note" role="status">
                <Ico n="check" className="sm" />
                {t('onboarding.markedDone', { count: Object.keys(marks).length })}, {t('onboarding.markedOpen', { count: open })}
              </p>
            </>
          )}
        </div>
        <footer>
          {step > 0 ? (
            <button type="button" className="btn ghost" onClick={() => setStep(step - 1)}>
              <Ico n="left" className="sm" />
              {t('onboarding.back')}
            </button>
          ) : (
            <button type="button" className="btn ghost" onClick={() => finish('skip')}>
              {t('onboarding.skip')}
            </button>
          )}
          <span className="grow" />
          {step === 0 && <span className="dim small">{t('onboarding.localOnly')}</span>}
          {step > 0 && step < 3 && (
            <button type="button" className="btn pri" onClick={() => setStep(step + 1)}>
              {t('onboarding.next')}
              <Ico n="right" className="sm" />
            </button>
          )}
          {step === 3 && (
            <button type="button" className="btn pri" onClick={() => finish('own')}>
              {t('onboarding.finish')}
              <Ico n="right" className="sm" />
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
