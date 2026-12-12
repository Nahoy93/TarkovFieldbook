import { useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { routeHref } from '../app/useHashRoute.ts';
import { Check } from '../components/controls.tsx';
import type { GameData } from '../data/types.ts';
import type { Lookups } from '../data/useGameData.ts';
import {
  CHAPTERS,
  DEBTOR_MAX_EVIDENCE,
  DECISIONS,
  ENDING_INFO,
  ENDINGS,
  EVIDENCE,
  MAJOR_EVIDENCE_NEEDED,
  RULES,
  STORY_CHAPTERS_WIKI,
  STORY_CHECKED,
  STORY_PATCH,
  wikiUrl,
  type Ending,
  type EndingId,
  type StoryDecision,
  type Text,
} from '../data/story.ts';
import { adviceFor, effectiveChoices, evidenceCount, isAsked, openWarnings, possibleEndings } from '../domain/story.ts';
import { useFormat } from '../format.ts';
import { useProfile, useSettings, useStore } from '../state/store.ts';

const endingName = (id: EndingId) => ENDING_INFO.find((e) => e.id === id)?.name ?? id;
const chapterOf = (decisionId: string) => CHAPTERS.find((c) => c.decisions.includes(decisionId));

function Decision({
  decision,
  goal,
  choices,
  lookups,
  tx,
}: {
  decision: StoryDecision;
  goal: EndingId | null;
  choices: Record<string, string>;
  lookups: Lookups;
  tx: (text: Text) => string;
}) {
  const { t } = useTranslation();
  const profile = useProfile();
  const setStoryChoice = useStore((s) => s.setStoryChoice);
  const taken = choices[decision.id];
  const byQuest = decision.options.find((o) => o.quest && profile.tasks[o.quest] === 'done');
  const asked = isAsked(decision, choices);
  const advice = goal ? adviceFor(decision, goal, choices) : undefined;
  const pickLabel = (id?: string) => {
    const option = decision.options.find((o) => o.id === id);
    return option ? tx(option.label) : '';
  };
  const tone =
    advice?.advice === 'lost' ? 'bad' : advice?.advice === 'must' || advice?.advice === 'risk' ? 'warn' : advice?.advice === 'ok' ? 'good' : '';
  const before = decision.after && DECISIONS.find((d) => d.id === decision.after?.decision);

  return (
    <section id={`val-${decision.id}`} className={`sy-sdc ${tone}`} aria-label={tx(decision.question)}>
      <h5>
        {tx(decision.question)}
        {decision.final && <span className="tg hot">{t('story.final')}</span>}
      </h5>
      {before && !asked && (
        <p className="mute">{t('story.notAsked', { option: tx(before.options.find((o) => o.id === decision.after?.option)!.label) })}</p>
      )}
      {advice && advice.advice !== 'free' && (
        <p className={`sy-sad ${tone}`} role={tone === 'warn' || tone === 'bad' ? 'alert' : undefined}>
          {(tone === 'warn' || tone === 'bad') && <b aria-hidden="true">⚠ </b>}
          {t(`story.advice.${advice.advice}`, { ending: endingName(goal!), option: pickLabel(advice.pick) })}
        </p>
      )}
      <div className="sy-sop" role="group" aria-label={t('story.yourChoice')}>
        {decision.options.map((o) => {
          const closes = goal ? !o.keeps.includes(goal) : false;
          const isPick = advice?.pick === o.id && advice.advice !== 'skip';
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={taken === o.id}
              disabled={!!byQuest || !asked}
              className={[closes ? 'sy-closes' : '', isPick ? 'sy-pick' : ''].join(' ').trim() || undefined}
              onClick={() => setStoryChoice(decision.id, taken === o.id ? null : o.id)}
            >
              <b>{tx(o.label)}</b>
              <span>{tx(o.result)}</span>
              {goal && o.keeps.length < ENDINGS.length && (
                <span className="sy-kp">{o.keeps.map(endingName).join(' · ')}</span>
              )}
            </button>
          );
        })}
      </div>
      {byQuest && <p className="mute">{t('story.byQuest', { quest: lookups.taskName(byQuest.quest!) })}</p>}
      {decision.why && <p className="mute">{tx(decision.why)}</p>}
    </section>
  );
}

function GoalPanel({
  ending,
  choices,
  data,
  tx,
}: {
  ending: Ending;
  choices: Record<string, string>;
  data: GameData;
  tx: (text: Text) => string;
}) {
  const { t } = useTranslation();
  const profile = useProfile();
  const setStoryCheck = useStore((s) => s.setStoryCheck);
  const checks = profile.story.checks;
  const evidence = evidenceCount(checks);
  const warnings = openWarnings(ending.id, choices);
  const rules = RULES.filter((r) => r.endings.includes(ending.id));
  const stations = new Set(data.hideout.map((s) => s.id));

  return (
    <div className="sy-sgp">
      <section>
        <h3>{t('story.warningsTitle', { ending: ending.name })}</h3>
        {warnings.length === 0 ? (
          <p className="mute">{t('story.noWarnings', { ending: ending.name })}</p>
        ) : (
          <ol className="sy-swl">
            {warnings.map((w) => {
              const chapter = chapterOf(w.decision.id);
              return (
                <li key={w.decision.id}>
                  <a href={`#val-${w.decision.id}`} onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(`val-${w.decision.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}>
                    {chapter?.name}: {tx(w.decision.question)}
                  </a>
                  <span> → {tx(w.decision.options.find((o) => o.id === w.pick)!.label)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <section>
        <h3>{t('story.route')}</h3>
        <ol className="sy-srt">
          {ending.route.map((step) => (
            <li key={step.en}>{tx(step)}</li>
          ))}
        </ol>
        <p>
          <b>{t('story.cost')}:</b> {tx(ending.cost)}
        </p>
      </section>
      <section>
        <h3>{t('story.requirements', { ending: ending.name })}</h3>
        <ul className="sy-srq">
          {ending.requirements.map((r) => {
            const key = `rq:${ending.id}:${r.id}`;
            let auto: boolean | undefined;
            if (r.evidence !== undefined) auto = evidence >= r.evidence;
            else if (r.station && stations.has(r.station.id)) auto = (profile.hideout[r.station.id] ?? 0) >= r.station.level;
            const done = auto ?? !!checks[key];
            return (
              <li key={r.id} className={done ? 'ok' : undefined}>
                {auto === undefined ? (
                  <Check checked={done} label={tx(r.text)} onChange={(on) => setStoryCheck(key, on)} />
                ) : (
                  <span className={done ? 'sy-sau ok' : 'sy-sau'} aria-hidden="true">
                    {done ? '✓' : '·'}
                  </span>
                )}
                <span>
                  {tx(r.text)}
                  {r.station && auto !== undefined && <small className="mute"> ({t('story.fromHideout')})</small>}
                  {r.evidence !== undefined && <small className="mute"> ({t('story.evidenceCount', { count: evidence, total: EVIDENCE.length })})</small>}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      {rules.length > 0 && (
        <section>
          <h3>{t('story.rules')}</h3>
          <ul className="sy-srt">
            {rules.map((r) => (
              <li key={r.text.en}>{tx(r.text)}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function StoryView({ data, lookups }: { data: GameData; lookups: Lookups }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { lang } = useSettings();
  const profile = useProfile();
  const setStoryGoal = useStore((s) => s.setStoryGoal);
  const setStoryCheck = useStore((s) => s.setStoryCheck);
  const tx = (text: Text) => text[lang];

  const story = profile.story;
  const choices = useMemo(() => effectiveChoices(story, profile.tasks), [story, profile.tasks]);
  const open = possibleEndings(choices);
  const goal = story.goal;
  const goalInfo = ENDING_INFO.find((e) => e.id === goal);
  const evidence = evidenceCount(story.checks);
  const mapIds = new Set(data.maps.map((m) => m.id));

  return (
    <div className="sy-sv">
      <header className="vh">
        <h2>{t('story.title')}</h2>
        <p className="lede">{t('story.intro')}</p>
        <p className="mute">
          <Trans
            i18nKey="story.source"
            values={{ date: format.day(STORY_CHECKED), patch: STORY_PATCH }}
            components={{ wiki: <a href={wikiUrl(STORY_CHAPTERS_WIKI)} target="_blank" rel="noreferrer" /> }}
          />
        </p>
      </header>

      <section className="sy-sgo" aria-label={t('story.goal')}>
        <h3>{t('story.goal')}</h3>
        <p className="mute">{t('story.goalHelp')}</p>
        <div className="sy-sgl" role="group" aria-label={t('story.goal')}>
          {ENDING_INFO.map((e) => {
            const isOpen = open.includes(e.id);
            return (
              <button
                key={e.id}
                type="button"
                className={isOpen ? 'sy-sge' : 'sy-sge sy-shut'}
                aria-pressed={goal === e.id}
                onClick={() => setStoryGoal(goal === e.id ? null : e.id)}
              >
                <span className="sy-sgn">{e.name}</span>
                <span>{tx(e.tagline)}</span>
                <span className="mute">{tx(e.cost)}</span>
                <span className={isOpen ? 'pill p-avail' : 'pill p-failed'}>
                  <span className="dot" />
                  {isOpen ? t('story.open') : t('story.closed')}
                </span>
              </button>
            );
          })}
        </div>
        {open.length === 0 && <p className="sy-sad bad">{t('story.allClosed')}</p>}
        {goal && !open.includes(goal) && open.length > 0 && <p className="sy-sad bad" role="alert">⚠ {t('story.lostGoal', { ending: endingName(goal) })}</p>}
      </section>

      <div className="sy-sl">
        <div className="sy-sch">
          <h3>{t('story.chapters')}</h3>
          {CHAPTERS.map((c, i) => {
            const done = !!story.checks[`ch:${c.id}`];
            return (
              <article key={c.id} id={`kap-${c.id}`} className={done ? 'sy-sc done' : 'sy-sc'}>
                <header className="qh">
                  <span className="sy-scn">{i + 1}</span>
                  <h4>{c.name}</h4>
                  {c.optional && <span className="tg">{t('story.optional')}</span>}
                  <a className="lnk" href={wikiUrl(c.wiki)} target="_blank" rel="noreferrer">
                    {t('story.wiki')}
                  </a>
                  <span className="sy-scd">
                    <Check checked={done} label={t('story.chapterDone')} onChange={(on) => setStoryCheck(`ch:${c.id}`, on)} />
                  </span>
                </header>
                <p className="sy-sab">{tx(c.about)}</p>
                <p>
                  <b>{t('story.starts')}:</b> {tx(c.start)}
                </p>
                <details open={!done}>
                  <summary>{t('story.steps')}</summary>
                  <ol className="qo">
                    {c.steps.map((s) => (
                      <li key={s.en}>{tx(s)}</li>
                    ))}
                  </ol>
                </details>
                {c.warnings.length > 0 && (
                  <div className="sy-swn">
                    <b>{t('story.warnings')}:</b>
                    <ul>
                      {c.warnings.map((w) => (
                        <li key={w.en}>{tx(w)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {c.decisions.length > 0 && (
                  <div className="sy-sds">
                    {c.decisions.map((id) => (
                      <Decision key={id} decision={DECISIONS.find((d) => d.id === id)!} goal={goal} choices={choices} lookups={lookups} tx={tx} />
                    ))}
                  </div>
                )}
                {c.evidence.length > 0 && (
                  <div className="sy-sev">
                    <b>{t('story.evidence')}:</b>
                    <ul>
                      {c.evidence.map((id) => {
                        const ev = EVIDENCE.find((e) => e.id === id)!;
                        const key = `ev:${id}`;
                        return (
                          <li key={id}>
                            <Check checked={!!story.checks[key]} label={ev.name} onChange={(on) => setStoryCheck(key, on)} />
                            <span>
                              <span lang="en">{ev.name}</span> <small className="mute">{tx(ev.where)}</small>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                <p className="mute sy-scm">
                  {c.achievement && <span>{t('story.achievement', { name: c.achievement })}</span>}
                  {c.maps.length > 0 && (
                    <span>
                      {t('story.maps')}:{' '}
                      {c.maps.map((m, n) => (
                        <span key={m}>
                          {n > 0 && ', '}
                          {mapIds.has(m) ? <a href={routeHref('map', m)}>{lookups.mapName(m)}</a> : mapLabel(m)}
                        </span>
                      ))}
                    </span>
                  )}
                </p>
              </article>
            );
          })}
        </div>

        <aside className="sy-sas">
          <section className="sy-sevs">
            <h3>
              {t('story.evidence')} <span className="mute">{t('story.evidenceCount', { count: evidence, total: EVIDENCE.length })}</span>
            </h3>
            <div className="bar">
              <i style={{ width: `${(evidence / EVIDENCE.length) * 100}%` }} />
            </div>
            {(goal === 'savior' || !goal) && <p className="mute">{t('story.evidenceSavior', { count: MAJOR_EVIDENCE_NEEDED })}</p>}
            {(goal === 'debtor' || !goal) && <p className="mute">{t('story.evidenceDebtor', { count: DEBTOR_MAX_EVIDENCE })}</p>}
          </section>
          {goalInfo ? <GoalPanel ending={goalInfo} choices={choices} data={data} tx={tx} /> : <p className="hint">{t('story.noGoal')}. {t('story.goalHelp')}</p>}
        </aside>
      </div>
    </div>
  );
}

/** "streets-of-tarkov" as "Streets of Tarkov", for a map the snapshot does not have. */
const mapLabel = (id: string) =>
  id
    .split('-')
    .map((w, i) => (i > 0 && w === 'of' ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
