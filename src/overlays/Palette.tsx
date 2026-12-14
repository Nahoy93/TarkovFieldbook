/**
 * Search everything (Ctrl K or /): quests, items (with keep or sell), maps, hideout stations and
 * commands such as "level 25", "pve" or a style. Arrows and Enter, all from the keyboard.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { Ico, type IconName } from '../app/icons.tsx';
import { fold, isActive } from '../app/model.ts';
import { go } from '../app/route.ts';
import { objectiveMatch, searchIndex } from '../app/search.ts';
import { Av, ItemIcon, Status, StationPic, toast, useUI } from '../app/ui.tsx';
import { wikiThumb } from '../data/pictures.ts';
import { KeepLine } from '../pages/Items.tsx';
import { MAX_LEVEL, MODES } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { THEMES } from '../theme/themes.ts';

type Group = 'commands' | 'todo' | 'quests' | 'items' | 'maps' | 'hideout';

interface Hit {
  key: string;
  group: Group;
  title: string;
  sub?: string;
  /** Extra words a command is found by. */
  words?: string;
  icon: ReactNode;
  right?: ReactNode;
  run: () => void;
  score: number;
}

const ic = (n: IconName) => (
  <span className="ic">
    <Ico n={n} />
  </span>
);

function score(text: string, words: string[]): number {
  if (!words.length) return 1;
  const t = fold(text);
  let s = 0;
  for (const w of words) {
    const at = t.indexOf(w);
    if (at < 0) return 0;
    s += at === 0 ? 3 : t[at - 1] === ' ' ? 2 : 1;
  }
  return s;
}

export default function Palette() {
  const { t } = useTranslation();
  const m = useM();
  const mode = useStore((s) => s.settings.mode);
  // Starts with what was typed while it loaded.
  const [q, setQ] = useState(() => useUI.getState().seed);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    useUI.getState().set({ seed: '' });
    const el = input.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const hits = useMemo(() => {
    const ui = useUI.getState();
    const store = useStore.getState();
    const close = () => ui.set({ palette: false });
    const words = fold(q).split(' ').filter(Boolean);
    const out: Hit[] = [];
    const done = (fn: () => void) => () => {
      fn();
      close();
    };
    const where = (traderId: string, mapId: string | null) => [m.traderName(traderId), m.mapName(mapId)].filter(Boolean).join(' · ');
    // Commands.
    const level = /^(?:nivå|niva|level|lvl)?\s*(\d{1,2})$/.exec(fold(q));
    if (level && Number(level[1]) >= 1 && Number(level[1]) <= MAX_LEVEL) {
      const n = Number(level[1]);
      out.push({
        key: 'lvl',
        group: 'commands',
        title: t('palette.setLevel', { level: n }),
        icon: ic('user'),
        score: 99,
        run: done(() => {
          store.setLevel(n);
          toast({ title: t('palette.levelSet', { level: n }), icon: 'user' });
        }),
      });
    }
    const best = m.maps.find((x) => x.plan) ?? m.maps[0];
    const commands: Omit<Hit, 'score'>[] = [
      { key: 'go-overview', group: 'commands', title: t('palette.go', { page: t('nav.overview') }), icon: ic('home'), run: done(() => go('overview')) },
      { key: 'go-quests', group: 'commands', title: t('palette.go', { page: t('nav.quests') }), icon: ic('quests'), run: done(() => go('quests')) },
      { key: 'go-map', group: 'commands', title: t('palette.go', { page: t('nav.map') }), icon: ic('map'), run: done(() => go('map')) },
      { key: 'go-hideout', group: 'commands', title: t('palette.go', { page: t('nav.hideout') }), icon: ic('hideout'), run: done(() => go('hideout')) },
      { key: 'go-items', group: 'commands', title: t('palette.go', { page: t('nav.items') }), icon: ic('items'), run: done(() => go('items')) },
      { key: 'go-story', group: 'commands', title: t('palette.go', { page: t('nav.story') }), icon: ic('story'), run: done(() => go('story')) },
      { key: 'go-goals', group: 'commands', title: t('palette.go', { page: t('nav.goals') }), icon: ic('star'), run: done(() => go('goals')) },
      {
        key: 'import',
        group: 'commands',
        title: t('palette.import'),
        words: t('palette.importWords'),
        icon: ic('download'),
        run: () => ui.set({ palette: false, sheet: 'import' }),
      },
      ...(best
        ? [
            {
              key: 'raid',
              group: 'commands' as const,
              title: t('palette.raid', { map: best.map.name }),
              words: 'raid',
              icon: ic('raid'),
              run: done(() => {
                ui.set({ raid: true });
                go('map', best.map.id);
              }),
            },
          ]
        : []),
      { key: 'settings', group: 'commands', title: t('palette.settings'), words: t('palette.settingsWords'), icon: ic('gear'), run: () => ui.set({ palette: false, sheet: 'settings' }) },
      { key: 'keys', group: 'commands', title: t('palette.keys'), words: t('palette.keysWords'), icon: ic('keyboard'), run: () => ui.set({ palette: false, keys: true }) },
      {
        key: 'lang',
        group: 'commands',
        title: store.settings.lang === 'sv' ? 'Switch to English' : 'Byt till svenska',
        words: 'language språk english svenska',
        icon: ic('globe'),
        run: done(() => store.setLang(store.settings.lang === 'sv' ? 'en' : 'sv')),
      },
      ...MODES.filter((x) => x !== mode).map((x) => ({
        key: `mode-${x}`,
        group: 'commands' as const,
        title: t('palette.mode', { mode: t(`modeInText.${x}`) }),
        words: `${t('palette.modeWords')} ${x}`,
        icon: ic('refresh'),
        run: done(() => store.setMode(x)),
      })),
      ...THEMES.map((x) => ({
        key: `theme-${x}`,
        group: 'commands' as const,
        title: t('palette.theme', { name: t(`themes.${x}.name`) }),
        words: t('palette.themeWords'),
        icon: ic('palette'),
        run: done(() => store.setTheme(x)),
      })),
    ];
    for (const c of commands) {
      const s = score(`${c.title} ${c.words ?? ''}`, words);
      if (s && (words.length || ['go-quests', 'go-map', 'import', 'raid'].includes(c.key))) out.push({ ...c, score: s + (words.length ? 0 : 50) });
    }
    if (!words.length) {
      // Without a query: the quests to do next.
      m.tasks
        .filter((x) => isActive(m.states.get(x.id)))
        .slice(0, 5)
        .forEach((x) =>
          out.push({
            key: `q-${x.id}`,
            group: 'todo',
            title: x.name,
            sub: where(x.traderId, x.mapId),
            icon: <Av trader={m.trader.get(x.traderId)} />,
            score: 10,
            run: done(() => go('quests', x.id)),
          }),
        );
      return out;
    }
    const index = searchIndex(m.b.data);
    for (const x of m.tasks) {
      let s = score(x.name, words) * 3 || score(where(x.traderId, x.mapId), words);
      // Found by what an objective says or asks for: that objective is shown.
      let sub = where(x.traderId, x.mapId);
      if (!s && words.every((w) => index.get(x.id)?.includes(w))) {
        s = 1;
        const o = objectiveMatch(x, words);
        if (o) sub = o.description;
      }
      if (!s) continue;
      out.push({
        key: `q-${x.id}`,
        group: 'quests',
        title: x.name,
        sub,
        icon: <Av trader={m.trader.get(x.traderId)} />,
        right: <Status s={m.states.get(x.id)!.status} />,
        score: s,
        run: done(() => go('quests', x.id)),
      });
    }
    for (const i of m.items.values()) {
      const s = score(`${i.name} ${i.shortName ?? ''}`, words);
      if (!s) continue;
      out.push({
        key: `i-${i.id}`,
        group: 'items',
        title: i.name,
        icon: <ItemIcon item={i} size={30} />,
        right: <KeepLine item={i} />,
        score: s,
        run: done(() => go('items', i.id)),
      });
    }
    for (const x of m.maps) {
      const s = score(x.map.name, words);
      if (!s) continue;
      out.push({
        key: `m-${x.map.id}`,
        group: 'maps',
        title: x.map.name,
        sub: x.quests.length ? t('palette.mapQuests', { count: x.quests.length }) : t('palette.mapNone'),
        icon: x.plan ? (
          <span className="ic mapic">
            <img src={wikiThumb(x.plan.image, 120)} alt="" />
          </span>
        ) : (
          ic('map')
        ),
        score: s * 3,
        run: done(() => go('map', x.map.id)),
      });
    }
    for (const st of m.stations) {
      const s = score(st.station.name, words);
      if (!s) continue;
      out.push({
        key: `h-${st.station.id}`,
        group: 'hideout',
        title: st.station.name,
        sub: t('hideout.levelOf', { current: st.current, max: st.max }),
        icon: <StationPic station={st.station} className="sm" />,
        score: s * 2,
        run: done(() => go('hideout', st.station.id)),
      });
    }
    // Best first, a few per group, groups in the order of their best hit.
    out.sort((a, b) => b.score - a.score);
    const per = new Map<string, number>();
    return out.filter((h) => {
      const n = per.get(h.group) ?? 0;
      per.set(h.group, n + 1);
      return n < (h.group === 'commands' ? 4 : 6);
    });
  }, [q, m, mode, t]);

  const groups: { name: Group; hits: Hit[] }[] = [];
  for (const h of hits) {
    const g = groups.find((x) => x.name === h.group);
    if (g) g.hits.push(h);
    else groups.push({ name: h.group, hits: [h] });
  }
  const flat = groups.flatMap((g) => g.hits);
  const sel = Math.min(at, flat.length - 1);
  const close = () => useUI.getState().set({ palette: false });

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [sel]);

  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={t('palette.title')}>
        <div className="pal-in">
          <Ico n="search" className="lg" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setAt((sel + 1) % Math.max(1, flat.length));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setAt((sel - 1 + flat.length) % Math.max(1, flat.length));
              } else if (e.key === 'Enter') flat[sel]?.run();
              else if (e.key === 'Escape') close();
            }}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.title')}
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-list"
            aria-activedescendant={flat[sel] ? `pal-${flat[sel].key}` : undefined}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-res" ref={list} id="pal-list" role="listbox" aria-label={t('palette.results')}>
          {!flat.length && <div className="empty">{t('palette.none', { q })}</div>}
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={t(`palette.group.${g.name}`)}>
              <div className="pal-g lbl" aria-hidden="true">
                {t(`palette.group.${g.name}`)}
              </div>
              {g.hits.map((h) => {
                const i = flat.indexOf(h);
                return (
                  <div
                    key={h.key}
                    id={`pal-${h.key}`}
                    className="pal-it"
                    role="option"
                    aria-selected={i === sel}
                    onMouseMove={() => i !== sel && setAt(i)}
                    onClick={h.run}
                  >
                    {h.icon}
                    <span className="grow">
                      <b>{h.title}</b>
                      {h.sub && <small>{h.sub}</small>}
                    </span>
                    {h.right}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="pal-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> {t('palette.choose')}
          </span>
          <span>
            <kbd>Enter</kbd> {t('palette.open')}
          </span>
          <span>{t('palette.keepHint')}</span>
        </div>
      </div>
    </>
  );
}
