/**
 * Story: pick the ending you aim for; every chapter and choice then says whether it keeps that
 * ending open, and the side shows the warnings ahead, the way there and what the ending needs.
 */
import { Trans, useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { Ico, type IconName } from '../app/icons.tsx';
import { href } from '../app/route.ts';
import { Bar, Chk } from '../app/ui.tsx';
import {
  CHAPTERS,
  DEBTOR_MAX_EVIDENCE,
  DECISIONS,
  ENDING_INFO,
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
import { adviceFor, effectiveChoices, evidenceCount, isAsked, openWarnings, possibleEndings, type DecisionAdvice } from '../domain/story.ts';
import { useFormat } from '../format.ts';
import { useStore } from '../state/store.ts';

const endingName = (id: EndingId) => ENDING_INFO.find((e) => e.id === id)?.name ?? id;
const chapterOf = (decisionId: string) => CHAPTERS.find((c) => c.decisions.includes(decisionId));
const ADVICE_ICON: Record<DecisionAdvice, IconName> = {
  ok: 'check',
  lost: 'alert',
  must: 'alert',
  risk: 'alert',
  tip: 'info',
  worse: 'info',
  free: 'info',
  skip: 'info',
};

/** The texts of the story in the chosen language. */
function useTx() {
  const lang = useStore((s) => s.settings.lang);
  return (text: Text) => text[lang];
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

export default function Story() {
  const { t } = useTranslation();
  const m = useM();
  const format = useFormat();
  const tx = useTx();
  const p = m.profile;
  const setStoryGoal = useStore((s) => s.setStoryGoal);
  const setStoryCheck = useStore((s) => s.setStoryCheck);
  const choices = effectiveChoices(p.story, p.tasks);
  const open = possibleEndings(choices);
  const goal = p.story.goal;
  const ending = ENDING_INFO.find((e) => e.id === goal);
  const chaptersDone = CHAPTERS.filter((c) => p.story.checks[`ch:${c.id}`]).length;

  return (
    <div className="page">
      <div className="ph">
        <div className="grow">
          <h2>{t('story.title')}</h2>
          <p>{t('story.intro', { done: chaptersDone, total: CHAPTERS.length })}</p>
          <p className="small mut">
            <Trans
              i18nKey="story.source"
              values={{ date: format.day(STORY_CHECKED), patch: STORY_PATCH }}
              components={{ wiki: <a href={wikiUrl(STORY_CHAPTERS_WIKI)} target="_blank" rel="noreferrer" /> }}
            />
          </p>
        </div>
      </div>
      <div className="ends" role="group" aria-label={t('story.goal')}>
        {ENDING_INFO.map((e) => {
          const isOpen = open.includes(e.id);
          return (
            <button key={e.id} type="button" className="end" aria-pressed={goal === e.id} aria-disabled={!isOpen} onClick={() => setStoryGoal(goal === e.id ? null : e.id)}>
              <b>{e.name}</b>
              <span>{tx(e.tagline)}</span>
              <span className={`open ${isOpen ? 'yes' : 'no'}`}>{isOpen ? t('story.open') : t('story.closed')}</span>
            </button>
          );
        })}
      </div>
      {open.length === 0 && (
        <p className="warnbox" role="alert">
          <Ico n="alert" />
          {t('story.allClosed')}
        </p>
      )}
      {goal && !open.includes(goal) && open.length > 0 && (
        <p className="warnbox bad" role="alert">
          <Ico n="alert" />
          {t('story.lostGoal', { ending: endingName(goal) })}
        </p>
      )}

      <div className="story-lay">
        <div>
          {CHAPTERS.map((c, i) => {
            const done = !!p.story.checks[`ch:${c.id}`];
            return (
              <div className={`chap${done ? ' done' : ''}`} key={c.id} id={`kap-${c.id}`}>
                <span className="num">{done ? <Ico n="check" className="sm" /> : i + 1}</span>
                <article className="card" aria-label={c.name}>
                  <header>
                    <h3>{c.name}</h3>
                    {c.optional && <span className="chip">{t('story.optional')}</span>}
                    <span className="grow" />
                    <Chk on={done} onChange={() => setStoryCheck(`ch:${c.id}`, !done)} label={t('story.chapterDone')} />
                  </header>
                  <div className="bd">
                    <p className="mut">{tx(c.about)}</p>
                    <p className="small">
                      <b>{t('story.starts')}:</b> {tx(c.start)}
                    </p>
                    <details open={!done}>
                      <summary>{t('story.steps')}</summary>
                      <ol className="steps-list">
                        {c.steps.map((s) => (
                          <li key={s.en}>{tx(s)}</li>
                        ))}
                      </ol>
                    </details>
                    {!done &&
                      c.warnings.map((w) => (
                        <div className="warnbox" key={w.en}>
                          <Ico n="alert" />
                          <span>{tx(w)}</span>
                        </div>
                      ))}
                    {c.decisions.map((id) => {
                      const d = DECISIONS.find((x) => x.id === id);
                      return d ? <Decision key={id} decision={d} goal={goal} choices={choices} /> : null;
                    })}
                    {c.evidence.length > 0 && (
                      <div className="tags" role="group" aria-label={t('story.evidence')}>
                        {c.evidence.map((eid) => {
                          const ev = EVIDENCE.find((x) => x.id === eid);
                          if (!ev) return null;
                          const on = !!p.story.checks[`ev:${eid}`];
                          return (
                            <button
                              key={eid}
                              type="button"
                              className={`chip ${on ? 'ok' : 'out'}`}
                              aria-pressed={on}
                              onClick={() => setStoryCheck(`ev:${eid}`, !on)}
                              title={tx(ev.where)}
                            >
                              <Ico n={on ? 'check' : 'find'} />
                              <span lang="en">{ev.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="tags">
                      {c.maps.map((id) =>
                        m.map.has(id) ? (
                          <a key={id} className="chip out" href={href('map', id)}>
                            <Ico n="pin" />
                            {m.mapName(id)}
                          </a>
                        ) : (
                          <span key={id} className="chip out">
                            <Ico n="pin" />
                            {mapLabel(id)}
                          </span>
                        ),
                      )}
                      {c.achievement && (
                        <span className="chip out">
                          <Ico n="star" />
                          {t('story.achievement', { name: c.achievement })}
                        </span>
                      )}
                      <a className="chip out" href={wikiUrl(c.wiki)} target="_blank" rel="noreferrer">
                        {t('common.wiki')} <Ico n="external" />
                      </a>
                    </div>
                  </div>
                </article>
              </div>
            );
          })}
        </div>

        <aside className="aside">
          {ending ? (
            <GoalCard ending={ending} choices={choices} />
          ) : (
            <section className="card">
              <header>
                <h3>{t('story.noGoal')}</h3>
              </header>
              <div className="bd">
                <p className="mut">{t('story.goalHelp')}</p>
              </div>
            </section>
          )}
          <Evidence goal={goal} />
          {ending && <Rules goal={ending.id} />}
        </aside>
      </div>
    </div>
  );
}

function Decision({ decision, goal, choices }: { decision: StoryDecision; goal: EndingId | null; choices: Record<string, string> }) {
  const { t } = useTranslation();
  const m = useM();
  const tx = useTx();
  const setStoryChoice = useStore((s) => s.setStoryChoice);
  const taken = choices[decision.id];
  const byQuest = decision.options.find((o) => o.quest && m.profile.tasks[o.quest] === 'done');
  const asked = isAsked(decision, choices);
  const advice = goal ? adviceFor(decision, goal, choices) : undefined;
  const label = (id?: string) => {
    const option = decision.options.find((o) => o.id === id);
    return option ? tx(option.label) : '';
  };
  const tone = advice?.advice === 'lost' ? 'bad' : advice?.advice === 'must' || advice?.advice === 'risk' ? 'warn' : advice?.advice === 'ok' ? 'good' : '';
  const before = decision.after && DECISIONS.find((d) => d.id === decision.after?.decision);
  const beforeOption = before?.options.find((o) => o.id === decision.after?.option);

  return (
    <section id={`val-${decision.id}`} className={`dec ${tone}`} aria-label={tx(decision.question)}>
      <span className="q">
        {tx(decision.question)}
        {decision.final && <span className="chip bad">{t('story.final')}</span>}
      </span>
      {beforeOption && !asked && <span className="small mut">{t('story.notAsked', { option: tx(beforeOption.label) })}</span>}
      {advice && advice.advice !== 'free' && (
        <span className={`adv ${advice.advice}`} role={tone === 'warn' || tone === 'bad' ? 'alert' : undefined}>
          <Ico n={ADVICE_ICON[advice.advice]} className="sm" />
          {t(`story.advice.${advice.advice}`, { ending: endingName(goal!), option: label(advice.pick) })}
        </span>
      )}
      <div className="opts" role="group" aria-label={t('story.yourChoice')}>
        {decision.options.map((o) => {
          const closes = goal ? !o.keeps.includes(goal) : false;
          const pick = advice?.pick === o.id && advice.advice !== 'skip';
          return (
            <button
              key={o.id}
              type="button"
              className={`btn opt${closes ? ' closes' : ''}${pick ? ' pick' : ''}`}
              aria-pressed={taken === o.id}
              disabled={!!byQuest || !asked}
              onClick={() => setStoryChoice(decision.id, taken === o.id ? null : o.id)}
            >
              <b>{tx(o.label)}</b>
              <small>{tx(o.result)}</small>
              {goal && o.keeps.length < ENDING_INFO.length && <small className="kp">{o.keeps.map(endingName).join(' · ')}</small>}
            </button>
          );
        })}
      </div>
      {byQuest?.quest && <span className="small mut">{t('story.byQuest', { quest: m.taskName(byQuest.quest) })}</span>}
      {decision.why && <span className="small mut">{tx(decision.why)}</span>}
    </section>
  );
}

function GoalCard({ ending, choices }: { ending: Ending; choices: Record<string, string> }) {
  const { t } = useTranslation();
  const m = useM();
  const tx = useTx();
  const setStoryCheck = useStore((s) => s.setStoryCheck);
  const p = m.profile;
  const evidence = evidenceCount(p.story.checks);
  const warnings = openWarnings(ending.id, choices);
  return (
    <section className="card">
      <header>
        <h3>{t('story.towards', { ending: ending.name })}</h3>
      </header>
      <div className="bd stack">
        <div>
          <h4>{t('story.warningsTitle', { ending: ending.name })}</h4>
          {warnings.length === 0 ? (
            <p className="mut small">{t('story.noWarnings', { ending: ending.name })}</p>
          ) : (
            <ol className="warnlist">
              {warnings.map((w) => {
                const pick = w.decision.options.find((o) => o.id === w.pick);
                return (
                  <li key={w.decision.id}>
                    <a
                      href={`#val-${w.decision.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        scrollTo(`val-${w.decision.id}`);
                      }}
                    >
                      {chapterOf(w.decision.id)?.name}: {tx(w.decision.question)}
                    </a>
                    {pick && <small>{t('story.pick', { option: tx(pick.label) })}</small>}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div>
          <h4>{t('story.route')}</h4>
          <ol className="steps-list">
            {ending.route.map((step) => (
              <li key={step.en}>{tx(step)}</li>
            ))}
          </ol>
          <p className="small">
            <b>{t('story.cost')}:</b> {tx(ending.cost)}
          </p>
        </div>
        <div>
          <h4>{t('story.requirements', { ending: ending.name })}</h4>
          <div className="reqs">
            {ending.requirements.map((r) => {
              const key = `rq:${ending.id}:${r.id}`;
              let auto: boolean | undefined;
              if (r.evidence !== undefined) auto = evidence >= r.evidence;
              else if (r.station && m.station.has(r.station.id)) auto = (p.hideout[r.station.id] ?? 0) >= r.station.level;
              const on = auto ?? !!p.story.checks[key];
              return (
                <div className={`req ${on ? 'ok' : 'un'}`} key={r.id}>
                  {auto === undefined ? (
                    <Chk on={on} onChange={() => setStoryCheck(key, !on)} label={tx(r.text)} />
                  ) : (
                    <span className="ri">
                      <Ico n={on ? 'check' : 'info'} />
                    </span>
                  )}
                  <span className="grow">
                    {tx(r.text)}
                    {r.station && auto !== undefined && <small className="mut"> ({t('story.fromHideout')})</small>}
                    {r.evidence !== undefined && (
                      <small className="mut"> ({t('story.evidenceCount', { count: evidence, total: EVIDENCE.length })})</small>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function Evidence({ goal }: { goal: EndingId | null }) {
  const { t } = useTranslation();
  const m = useM();
  const tx = useTx();
  const setStoryCheck = useStore((s) => s.setStoryCheck);
  const checks = m.profile.story.checks;
  const evidence = evidenceCount(checks);
  return (
    <section className="card">
      <header>
        <h3>{t('story.evidence')}</h3>
        <span className="grow" />
        <span className="chip">{t('story.evidenceCount', { count: evidence, total: EVIDENCE.length })}</span>
      </header>
      <div className="bd stack sm">
        <Bar p={evidence / EVIDENCE.length} ok={evidence >= MAJOR_EVIDENCE_NEEDED} />
        {(goal === 'savior' || !goal) && <p className="mut small">{t('story.evidenceSavior', { count: MAJOR_EVIDENCE_NEEDED })}</p>}
        {(goal === 'debtor' || !goal) && <p className="mut small">{t('story.evidenceDebtor', { count: DEBTOR_MAX_EVIDENCE })}</p>}
        {EVIDENCE.map((ev) => {
          const on = !!checks[`ev:${ev.id}`];
          return (
            <div key={ev.id} className={`req ${on ? 'ok' : 'un'}`}>
              <Chk on={on} onChange={() => setStoryCheck(`ev:${ev.id}`, !on)} label={ev.name} />
              <span className="grow">
                <span lang="en">{ev.name}</span>
                <span className="why mut">{tx(ev.where)}</span>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Rules({ goal }: { goal: EndingId }) {
  const { t } = useTranslation();
  const tx = useTx();
  const rules = RULES.filter((r) => r.endings.includes(goal));
  if (!rules.length) return null;
  return (
    <section className="card">
      <header>
        <h3>{t('story.rules')}</h3>
      </header>
      <div className="bd stack sm">
        {rules.map((r) => (
          <div className="warnbox" key={r.text.en}>
            <Ico n="alert" />
            <span>{tx(r.text)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** "streets-of-tarkov" as "Streets of Tarkov", for a map the snapshot does not have. */
const mapLabel = (id: string) =>
  id
    .split('-')
    .map((w, i) => (i > 0 && w === 'of' ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
