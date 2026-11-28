import { useMemo } from 'react';
import { LOCALES } from './i18n/index.ts';
import { useStore } from './state/store.ts';
import type { Lang } from './state/profile.ts';

export interface Format {
  number: (n: number) => string;
  signed: (n: number) => string;
  percent: (fraction: number) => string;
  date: (iso: string) => string;
  duration: (seconds: number) => string;
}

export function makeFormat(lang: Lang): Format {
  const locale = LOCALES[lang];
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(locale, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return {
    number: (n) => number.format(n),
    signed: (n) => signed.format(n),
    percent: (fraction) => percent.format(fraction * 100),
    date: (iso) => {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso : date.format(d);
    },
    duration: (seconds) => {
      const minutes = Math.round(seconds / 60);
      if (minutes < 60) return `${minutes} min`;
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return m ? `${h} h ${m} min` : `${h} h`;
    },
  };
}

export function useFormat(): Format {
  const lang = useStore((s) => s.settings.lang);
  return useMemo(() => makeFormat(lang), [lang]);
}
