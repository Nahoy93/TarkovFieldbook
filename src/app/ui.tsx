/** Small building blocks shared by the pages and the overlays: panels, toasts, pictures and controls. */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import type { HideoutStation, ItemRef, Trader } from '../data/types.ts';
import { isTextItem } from '../domain/items.ts';
import type { TaskStatus } from '../domain/quests.ts';
import { Ico, type IconName } from './icons.tsx';
import type { SyncLink } from './route.ts';

/* ---------- Passing UI state: overlays and toasts ---------- */

export interface Toast {
  id: number;
  title: string;
  sub?: string;
  icon?: IconName;
  undo?: () => void;
  action?: { label: string; run: () => void };
}

/** The tabs of the settings panel. */
export type SheetTab = 'profile' | 'import' | 'sync' | 'settings';

interface UI {
  palette: boolean;
  sheet: false | SheetTab;
  tour: boolean;
  keys: boolean;
  lightbox: { src: string; caption?: string } | null;
  /** The map opens in raid mode (from the overview or the search). */
  raid: boolean;
  /** Raid mode is on, on the map (the chat's Morse code may keep quiet then). */
  raiding: boolean;
  /** The chat between friends is open. */
  chat: boolean;
  /** A quest to show on the map when it opens (from the quest's details). */
  focus: string | null;
  /** What was typed while the search was still loading: the search starts with it. */
  seed: string;
  /** A sync or friend link to confirm (opened, or pasted in the settings). */
  link: SyncLink | null;
  toasts: Toast[];
  set: (patch: Partial<Omit<UI, 'set' | 'toast' | 'dismiss'>>) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}

let toastId = 0;
export const useUI = create<UI>((set) => ({
  palette: false,
  sheet: false,
  tour: false,
  keys: false,
  lightbox: null,
  raid: false,
  raiding: false,
  chat: false,
  focus: null,
  seed: '',
  link: null,
  toasts: [],
  // The settings panel and the chat take the same place: one opens, the other closes.
  set: (patch) => set(patch.sheet ? { ...patch, chat: false } : patch.chat ? { ...patch, sheet: false } : patch),
  toast: (t) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...t, id }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.undo ? 7000 : 4500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));
export const toast = (t: Omit<Toast, 'id'>) => useUI.getState().toast(t);

/** The toasts, after `children` (what else is told there, such as the Morse code playing). */
export function Toasts({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismiss);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {children}
      {toasts.map((x) => (
        <div className="toast" key={x.id}>
          <span className="ti">
            <Ico n={x.icon ?? 'check'} className="sm" />
          </span>
          <div className="grow">
            <b>{x.title}</b>
            {x.sub && <small>{x.sub}</small>}
          </div>
          {x.action && (
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                x.action!.run();
                dismiss(x.id);
              }}
            >
              {x.action.label}
            </button>
          )}
          {x.undo && (
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                x.undo!();
                dismiss(x.id);
              }}
            >
              <Ico n="undo" className="sm" />
              {t('common.undo')}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------- Pictures from the wiki ---------- */

/** An item's icon from the wiki, or its short name when it has none. */
export function ItemIcon({ item, size = 38, className }: { item: ItemRef; size?: number; className?: string }) {
  const box = { width: size + 2, height: size + 2 };
  // A hand-over that names no item ("any 10 items from the Food category") has no picture.
  if (isTextItem(item))
    return (
      <span className={`pic ph ${className ?? ''}`} style={box} aria-hidden="true">
        <Ico n="hand" />
      </span>
    );
  if (!item.icon)
    return (
      <span className={`pic ph ${className ?? ''}`} style={box} aria-hidden="true">
        {(item.shortName ?? item.name).slice(0, 3)}
      </span>
    );
  return (
    <span className={`pic ${className ?? ''}`} style={box} title={item.name}>
      <img src={item.icon} alt="" loading="lazy" width={size} height={size} />
    </span>
  );
}

export function Av({ trader, size, className }: { trader: Trader | undefined; size?: number; className?: string }) {
  const style = size ? { width: size, height: size } : undefined;
  return (
    <span className={`av ${className ?? ''}`} style={style} title={trader?.name}>
      {trader?.image ? <img src={trader.image} alt="" loading="lazy" /> : (trader?.name ?? '?').slice(0, 2)}
    </span>
  );
}

export function StationPic({ station, className }: { station: HideoutStation; className?: string }) {
  return (
    <span className={`pic ${className ?? ''}`}>{station.image ? <img src={station.image} alt="" loading="lazy" /> : <Ico n="hideout" />}</span>
  );
}

/* ---------- Controls ---------- */

export function Chk({ on, onChange, label, lg, disabled }: { on: boolean; onChange: () => void; label: string; lg?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={`chk${lg ? ' lg' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
    >
      {on && <Ico n="check" />}
    </button>
  );
}

export function Step({
  value,
  min = 0,
  max = 999,
  onChange,
  label,
  sm,
  format,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (n: number) => void;
  label: string;
  sm?: boolean;
  format?: (n: number) => ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <span className={`step${sm ? ' sm' : ''}`} role="group" aria-label={label}>
      <button type="button" aria-label={t('common.less', { what: label })} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Ico n="minus" className="sm" />
      </button>
      <output>{format ? format(value) : value}</output>
      <button type="button" aria-label={t('common.more', { what: label })} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Ico n="plus" className="sm" />
      </button>
    </span>
  );
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  lg,
  label,
}: {
  value: T;
  options: { id: T; label: ReactNode; n?: number }[];
  onChange: (v: T) => void;
  lg?: boolean;
  label: string;
}) {
  return (
    <div className={`seg${lg ? ' lg' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
          {o.n !== undefined && <span className="n">{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Tabs (the ARIA tab pattern): the arrow keys, Home and End move between them, and only the chosen
 * tab is in the Tab order. The panel they control takes tabPanel(id, value) from tabs.ts.
 */
export function Tabs<T extends string>({
  id,
  value,
  options,
  onChange,
  label,
  className,
}: {
  id: string;
  value: T;
  options: { id: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: ReactKeyboardEvent) => {
    const at = options.findIndex((o) => o.id === value);
    const next =
      e.key === 'ArrowRight' ? (at + 1) % options.length
      : e.key === 'ArrowLeft' ? (at - 1 + options.length) % options.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? options.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next].id);
    ref.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <div ref={ref} className={className} role="tablist" aria-label={label} onKeyDown={move}>
      {options.map((o) => (
        <button
          key={o.id}
          id={`${id}-tab-${o.id}`}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          aria-controls={`${id}-panel`}
          tabIndex={o.id === value ? 0 : -1}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Ring({ p, color, children }: { p: number; color?: string; children?: ReactNode }) {
  return (
    <span className="ringwrap">
      <span className="ring" style={{ ['--p' as string]: Math.round(p * 100), ['--c' as string]: color ?? 'var(--ac)' }} />
      {children !== undefined && <span className="ringval">{children}</span>}
    </span>
  );
}

export function Bar({ p, ok }: { p: number; ok?: boolean }) {
  return (
    <div className={`bar${ok ? ' ok' : ''}`} role="presentation">
      <i style={{ width: `${Math.max(0, Math.min(1, p)) * 100}%` }} />
    </div>
  );
}

export function Fir() {
  const { t } = useTranslation();
  return (
    <abbr className="fir" title={t('common.firTitle')}>
      {t('common.fir')}
    </abbr>
  );
}

export function Status({ s }: { s: TaskStatus }) {
  const { t } = useTranslation();
  return <span className={`status st-${s}`}>{t(`status.${s}`)}</span>;
}

/** A button that asks once more before it acts (instead of a browser dialog). */
export function Confirm({ children, ask, onConfirm, className }: { children: ReactNode; ask: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={`btn ${armed ? 'danger' : ''} ${className ?? ''}`}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? ask : children}
    </button>
  );
}

/** A panel that slides in from the right (from the bottom on a phone). */
export function Sheet({ title, onClose, children, head, body }: { title: string; onClose: () => void; children: ReactNode; head?: ReactNode; body?: string }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !useUI.getState().lightbox && !useUI.getState().link && close.current();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="hd">
          {head}
          <h2>{title}</h2>
          <button type="button" className="btn ghost ic" onClick={onClose} aria-label={t('common.close')}>
            <Ico n="close" />
          </button>
        </div>
        <div className={body ? `sb ${body}` : 'sb'}>{children}</div>
      </div>
    </>
  );
}

export function Lightbox() {
  const { t } = useTranslation();
  const lb = useUI((s) => s.lightbox);
  const set = useUI((s) => s.set);
  useEffect(() => {
    if (!lb) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && set({ lightbox: null });
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [lb, set]);
  if (!lb) return null;
  return (
    <div className="lightbox" onClick={() => set({ lightbox: null })} role="dialog" aria-modal="true" aria-label={lb.caption ?? t('common.picture')}>
      <div>
        <img src={lb.src} alt={lb.caption ?? ''} />
        {lb.caption && <p>{lb.caption}</p>}
      </div>
      <button type="button" className="btn" aria-label={t('common.close')}>
        <Ico n="close" />
      </button>
    </div>
  );
}

/** Whether a key press is typed into a field (shortcuts then stay away). */
export const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
};

const media = (query: string) => (typeof matchMedia === 'function' ? matchMedia(query) : null);

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => media(query)?.matches ?? true);
  useEffect(() => {
    const m = media(query);
    if (!m) return;
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Wide screens: the side-by-side layouts (list beside details, panel beside the map). */
export const WIDE = '(min-width: 901px)';
