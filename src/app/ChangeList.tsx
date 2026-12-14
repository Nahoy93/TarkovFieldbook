/** What changed in the quests, day by day: new, changed (and what) and removed quests. */
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { href } from './route.ts';
import { useM } from '../App.tsx';
import type { ChangedQuest, DataChanges } from '../data/types.ts';
import { useFormat } from '../format.ts';

const KINDS = ['added', 'changed', 'removed'] as const;

export default function ChangeList({ changes, max = Infinity }: { changes: DataChanges[]; max?: number }) {
  const { t } = useTranslation();
  const m = useM();
  const format = useFormat();
  const quest = (q: ChangedQuest) => {
    const what = q.what?.map((w) => t(`changes.what.${w}`)).join(', ');
    // A removed quest, or one not in this game mode, has no page to go to.
    const name = m.task.has(q.id) ? (
      <a href={href('quests', q.id)} lang="en">
        {q.name}
      </a>
    ) : (
      <span lang="en">{q.name}</span>
    );
    return (
      <>
        {name}
        {what && <small> ({what})</small>}
      </>
    );
  };
  return (
    <ul className="changes">
      {changes.map((day) => (
        <li key={day.date}>
          <b>{format.day(day.date)}</b>
          {KINDS.filter((kind) => day[kind].length).map((kind) => (
            <p key={kind}>
              <span className="lbl">{t(`changes.${kind}`)}</span>{' '}
              {day[kind].slice(0, max).map((q, i) => (
                <Fragment key={q.id}>
                  {i > 0 && ', '}
                  {quest(q)}
                </Fragment>
              ))}
              {day[kind].length > max && ` ${t('changes.more', { count: day[kind].length - max })}`}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
