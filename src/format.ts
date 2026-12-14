import { useMemo } from 'react';
import i18n, { LOCALES } from './i18n/index.ts';
import { useStore } from './state/store.ts';
import type { Lang } from './state/profile.ts';

export interface Format {
  number: (n: number) => string;
  signed: (n: number) => string;
  percent: (fraction: number) => string;
  date: (iso: string) => string;
  /** A calendar date without time (YYYY-MM-DD), such as the start of an event. */
  day: (isoDay: string) => string;
  /** Two calendar dates as a range: "3 Aug – 7 Dec 2026". */
  dayRange: (start: string, end: string) => string;
  duration: (seconds: number) => string;
  /** A time soon: "14:32" today, "Tue 09:10" within a week, the date and time after that. */
  when: (iso: string, now?: number) => string;
}

/** A YYYY-MM-DD date as midnight UTC, so it formats as the same day everywhere. */
const utcDay = (isoDay: string) => new Date(`${isoDay}T00:00:00Z`);

export function makeFormat(lang: Lang): Format {
  const locale = LOCALES[lang];
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(locale, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  const weekdayClock = new Intl.DateTimeFormat(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return {
    number: (n) => number.format(n),
    signed: (n) => signed.format(n),
    percent: (fraction) => percent.format(fraction * 100),
    date: (iso) => {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso : date.format(d);
    },
    day: (isoDay) => {
      const d = utcDay(isoDay);
      return Number.isNaN(d.getTime()) ? isoDay : day.format(d);
    },
    dayRange: (start, end) => {
      const a = utcDay(start);
      const b = utcDay(end);
      return Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a ? `${start} – ${end}` : day.formatRange(a, b);
    },
    duration: (seconds) => {
      const minutes = Math.round(seconds / 60);
      if (minutes < 60) return `${minutes} min`;
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return m ? `${h} h ${m} min` : `${h} h`;
    },
    when: (iso, now = Date.now()) => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      if (d.toDateString() === new Date(now).toDateString()) return clock.format(d);
      return d.getTime() - now < 6 * 86_400_000 ? weekdayClock.format(d) : date.format(d);
    },
  };
}

export function useFormat(): Format {
  const lang = useStore((s) => s.settings.lang);
  return useMemo(() => makeFormat(lang), [lang]);
}

const numbers = new Map<string, Intl.NumberFormat>();

/** A number in the language the app shows now ("1 412 000" in Swedish, "1,412,000" in English). */
export function num(n: number): string {
  const locale = LOCALES[i18n.language === 'sv' ? 'sv' : 'en'];
  let format = numbers.get(locale);
  if (!format) numbers.set(locale, (format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })));
  return format.format(n);
}

/** A build or craft time, short: "45 min", "6 h", "2 d 4 h"; no time at all is "instant". */
export function shortDuration(seconds: number): string {
  if (!seconds) return i18n.t('common.instant');
  const hours = Math.round(seconds / 3600);
  if (hours < 1) return `${Math.max(1, Math.round(seconds / 60))} min`;
  if (hours < 48) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`;
}
