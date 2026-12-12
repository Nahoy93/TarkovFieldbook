/**
 * What a Gunsmith quest asks of each weapon: its stats and the parts it must have, then the wiki's
 * example build with who sells each part, and pictures of it.
 */
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { ItemIcon, useUI } from '../app/ui.tsx';
import type { ShoppingRow, WeaponBuild, WeaponSpec } from '../data/types.ts';
import { useFormat } from '../format.ts';

const SYMBOL: Record<string, string> = { '>=': '≥', '<=': '≤', '>': '>', '<': '<' };

export default function WeaponBuilds({ builds }: { builds: WeaponBuild[] }) {
  const { t } = useTranslation();
  const format = useFormat();
  const m = useM();
  const setUI = useUI((s) => s.set);

  const statText = (spec: WeaponSpec): string | null => {
    const values = { compare: SYMBOL[spec.compare ?? ''] ?? '', value: spec.value === undefined ? '' : format.number(spec.value) };
    switch (spec.kind) {
      case 'durability':
      case 'ergonomics':
      case 'recoil':
      case 'sightingRange':
      case 'weight':
      case 'size':
        return spec.value === undefined ? null : t(`quests.weapon.spec.${spec.kind}`, values).replace(/\s+/g, ' ');
      case 'magazine':
        if (spec.value === undefined) return t('quests.weapon.spec.magazineAny');
        return t(spec.orNone ? 'quests.weapon.spec.magazineOrNone' : 'quests.weapon.spec.magazine', values);
      case 'silencer':
      case 'tacticalDevice':
      case 'foregrip':
        return t(`quests.weapon.spec.${spec.kind}`);
      default:
        return null;
    }
  };

  const sellerText = (row: ShoppingRow) =>
    row.sellers.map((s) => `${s.traderId ? m.traderName(s.traderId) : s.trader}${s.offers.length ? ` ${s.offers.join(' / ')}` : ''}`).join(' · ');

  return (
    <section className="dsec" aria-label={t('quests.weapon.title')}>
      <div className="lbl">{t('quests.weapon.title')}</div>
      {builds.map((build, b) => {
        const stats = build.specs.map((s) => ({ spec: s, text: statText(s) }));
        const shown = stats.filter((s) => s.text);
        // Lines the app cannot read are shown as the wiki words them.
        const other = stats.filter((s) => !s.text && s.spec.kind !== 'part');
        const parts = build.specs.filter((s) => s.kind === 'part' && s.parts?.length);
        const rows = build.shopping.filter((l): l is ShoppingRow => 'item' in l);
        return (
          <div key={`${build.weapon.id}-${b}`} className="gun">
            <h4>
              <ItemIcon item={build.weapon} size={30} />
              <span>
                <span className="mut">{t('quests.weapon.weapon')}</span> {build.weapon.name}
              </span>
            </h4>
            <div className="specs" aria-label={t('quests.weapon.stats')}>
              {shown.map(({ spec, text }, i) => (
                <span key={`${spec.kind}-${i}`} className="chip" title={spec.text}>
                  {text}
                </span>
              ))}
              {other.map(({ spec }, i) => (
                <span key={`o-${i}`} className="chip info" lang="en">
                  {spec.text}
                </span>
              ))}
            </div>

            {parts.length > 0 && (
              <>
                <h5>{t('quests.weapon.parts')}</h5>
                <ul className="parts must">
                  {parts.map((spec, i) => (
                    <li key={`p-${i}`} lang="en">
                      {(spec.parts ?? []).map((part, j) => (
                        <span key={part.id} className="part">
                          {j > 0 && <span className="plus">+</span>}
                          <ItemIcon item={part} size={26} />
                          {spec.variant && j === (spec.parts ?? []).length - 1
                            ? t('quests.weapon.partVariant', { name: part.name, variant: spec.variant })
                            : part.name}
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {build.notes.length > 0 && (
              <>
                <h5>{t('quests.weapon.notes')}</h5>
                <ul className="gnotes" lang="en">
                  {build.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </>
            )}

            {(rows.length > 0 || build.pictures.length > 0) && (
              <details className="gx">
                <summary>
                  {t('quests.weapon.example')} ({t('quests.weapon.exampleCount', { count: rows.length })})
                </summary>
                <p className="mut">{t('quests.weapon.exampleHint')}</p>
                {build.pictures.length > 0 && (
                  <div className="gal">
                    {build.pictures.map((x, i) => (
                      <button
                        type="button"
                        key={x.url}
                        onClick={() => setUI({ lightbox: { src: x.url, caption: t('quests.weapon.picture', { n: i + 1 }) } })}
                      >
                        <img src={x.thumb} alt={t('quests.weapon.picture', { n: i + 1 })} loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
                <ul className="parts">
                  {build.shopping.map((line, i) =>
                    'heading' in line ? (
                      <li key={`h-${i}`} className="h" lang="en">
                        {line.heading}
                      </li>
                    ) : (
                      <li key={`${line.item.id}-${i}`}>
                        <ItemIcon item={line.item} size={26} />
                        <span style={{ flex: 1 }}>
                          <span lang="en">{line.variant ? `${line.item.name} (${line.variant})` : line.item.name}</span>
                          <span className="sellers" title={t('quests.weapon.sellers')}>
                            {line.sellers.length ? sellerText(line) : t('quests.weapon.noSeller')}
                          </span>
                        </span>
                      </li>
                    ),
                  )}
                </ul>
              </details>
            )}
          </div>
        );
      })}
    </section>
  );
}
