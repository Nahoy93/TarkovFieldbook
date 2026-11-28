import { useTranslation } from 'react-i18next';
import type { WikiNote } from '../data/types.ts';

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
