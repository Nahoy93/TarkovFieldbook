import { useTranslation } from 'react-i18next';
import type { ItemRef, ShoppingRow, WeaponBuild, WeaponSpec } from '../data/types.ts';
import type { Format } from '../format.ts';

interface Props {
  builds: WeaponBuild[];
  traderName: (id: string) => string;
  format: Format;
}

const SYMBOL: Record<string, string> = { '>=': '≥', '<=': '≤', '>': '>', '<': '<' };

/** An item's icon, or its first letters when the wiki has no icon. */
function ItemIcon({ item }: { item: ItemRef }) {
  return (
    <span className="wi" aria-hidden="true">
      {item.icon ? <img src={item.icon} alt="" loading="lazy" /> : (item.shortName ?? item.name).slice(0, 3)}
    </span>
  );
}

/**
 * What a Gunsmith quest asks of each weapon: its stats and the parts it must have, then the wiki's
 * example build with who sells each part, and pictures of it.
 */
export function WeaponBuilds({ builds, traderName, format }: Props) {
  const { t } = useTranslation();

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
    row.sellers
      .map((s) => `${s.traderId ? traderName(s.traderId) : s.trader}${s.offers.length ? ` ${s.offers.join(' / ')}` : ''}`)
      .join(' · ');

  return (
    <section className="qw" aria-label={t('quests.weapon.title')}>
      {builds.map((build, b) => {
        const stats = build.specs.map((s) => ({ spec: s, text: statText(s) }));
        const shown = stats.filter((s) => s.text);
        // Lines the app cannot read are shown as the wiki words them.
        const other = stats.filter((s) => !s.text && s.spec.kind !== 'part');
        const parts = build.specs.filter((s) => s.kind === 'part' && s.parts?.length);
        const rows = build.shopping.filter((l): l is ShoppingRow => 'item' in l);
        return (
          <div key={`${build.weapon.id}-${b}`} className="qwb">
            <h4 className="qwh">
              <ItemIcon item={build.weapon} />
              <span>
                <span className="qwk">{t('quests.weapon.weapon')}</span> {build.weapon.name}
              </span>
            </h4>

            <div className="cl" aria-label={t('quests.weapon.stats')}>
              {shown.map(({ spec, text }, i) => (
                <span key={`${spec.kind}-${i}`} className="chip spec" title={spec.text}>
                  {text}
                </span>
              ))}
              {other.map(({ spec }, i) => (
                <span key={`o-${i}`} className="chip un" lang="en">
                  {spec.text}
                </span>
              ))}
            </div>

            {parts.length > 0 && (
              <>
                <h5>{t('quests.weapon.parts')}</h5>
                <ul className="qwp">
                  {parts.map((spec, i) => (
                    <li key={`p-${i}`} lang="en">
                      {(spec.parts ?? []).map((part, j) => (
                        <span key={part.id} className="qwi">
                          {j > 0 && <span className="plus">+</span>}
                          <ItemIcon item={part} />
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
                <ul className="qwn" lang="en">
                  {build.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </>
            )}

            {(rows.length > 0 || build.pictures.length > 0) && (
              <details className="qwx">
                <summary>
                  {t('quests.weapon.example')} ({t('quests.weapon.exampleCount', { count: rows.length })})
                </summary>
                <p className="hint">{t('quests.weapon.exampleHint')}</p>
                <ul className="qws">
                  {build.shopping.map((line, i) =>
                    'heading' in line ? (
                      <li key={`h-${i}`} className="qwg" lang="en">
                        {line.heading}
                      </li>
                    ) : (
                      <li key={`${line.item.id}-${i}`}>
                        <ItemIcon item={line.item} />
                        <span className="qwr">
                          <span lang="en">{line.variant ? `${line.item.name} (${line.variant})` : line.item.name}</span>
                          <span className="qwt" title={t('quests.weapon.sellers')}>
                            {line.sellers.length ? sellerText(line) : t('quests.weapon.noSeller')}
                          </span>
                        </span>
                      </li>
                    ),
                  )}
                </ul>
                {build.pictures.length > 0 && (
                  <div className="qwf">
                    {build.pictures.map((p, i) => (
                      <a key={p.url} href={p.url} target="_blank" rel="noreferrer">
                        <img src={p.thumb} alt={t('quests.weapon.picture', { n: i + 1 })} loading="lazy" />
                      </a>
                    ))}
                  </div>
                )}
              </details>
            )}
          </div>
        );
      })}
    </section>
  );
}
