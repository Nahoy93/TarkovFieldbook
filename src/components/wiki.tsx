import { useTranslation } from 'react-i18next';
import type { WikiDiff, WikiNote } from '../data/types.ts';

const FIELDS = [
  'trader',
  'level',
  'previous',
  'loyalty',
  'counter',
  'maps',
  'faction',
  'kappa',
  'duration',
  'players',
  'extractsPmc',
  'extractsScav',
  'bosses',
  'transits',
  'items',
  'time',
  'stations',
  'traders',
  'skills',
] as const;
type Field = (typeof FIELDS)[number];
const isField = (field: string): field is Field => (FIELDS as readonly string[]).includes(field);
/** Map and hideout fields whose values are what only one source lists. */
const ONLY_LISTS = new Set(['extractsPmc', 'extractsScav', 'bosses', 'transits', 'items', 'stations', 'traders', 'skills']);

/**
 * Where the wiki and tarkov.dev disagree, folded away under one line. `partLists`: the map and hideout
 * comparisons, whose lists show only what differs.
 */
export function WikiDiffs({ diffs, partLists }: { diffs: WikiDiff[] | undefined; partLists?: boolean }) {
  const { t } = useTranslation();
  if (!diffs?.length) return null;
  const value = (diff: WikiDiff, text: string) => {
    if (diff.field === 'kappa' && (text === 'yes' || text === 'no')) return t(`wiki.${text}`);
    return text;
  };
  return (
    <details className="wd">
      <summary>{t('wiki.diffs', { count: diffs.length })}</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr">{t('wiki.field')}</span>
            </th>
            <th scope="col">{t('wiki.wiki')}</th>
            <th scope="col">tarkov.dev</th>
          </tr>
        </thead>
        <tbody>
          {diffs.map((diff) => (
            <tr key={diff.field}>
              <th scope="row">{isField(diff.field) ? t(`wiki.fields.${diff.field}`) : diff.field}</th>
              <td lang="en">{value(diff, diff.wiki)}</td>
              <td lang="en">{value(diff, diff.tarkovDev)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {partLists && diffs.some((diff) => ONLY_LISTS.has(diff.field)) && <p className="mute">{t('wiki.listHint')}</p>}
    </details>
  );
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** How something differs in the seasonal mode, as the wiki words it (English). */
export function SeasonalNotes({ notes }: { notes: WikiNote[] | undefined }) {
  const { t } = useTranslation();
  const seasonal = (notes ?? []).filter((note) => note.kind === 'seasonalChange');
  return seasonal.map((note) => (
    <p key={note.text} className="qn">
      <b>{t('wiki.seasonal')}</b> <span lang="en">{sentence(note.text)}</span>
    </p>
  ));
}
