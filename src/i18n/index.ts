import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { inShell } from '../desktop/bridge.ts';
import type { Lang } from '../state/profile.ts';
import en from './en.ts';
import sv from './sv.ts';

export const LOCALES: Record<Lang, string> = { sv: 'sv-SE', en: 'en-GB' };

type Texts = { [key: string]: string | Texts };

/** One set of texts over another: where both have a text, the second one's. */
function over(base: Texts, other: Texts): Texts {
  const out: Texts = { ...base };
  for (const [key, value] of Object.entries(other)) {
    const under = out[key];
    out[key] = typeof value === 'object' && typeof under === 'object' ? over(under, value) : value;
  }
  return out;
}

/**
 * The texts as the Windows app shows them: those that speak of the browser read differently there
 * (`desktop.instead`, laid out like the texts it replaces).
 */
export const shellTexts = <T extends { desktop: { instead: object } }>(texts: T): T => over(texts as unknown as Texts, texts.desktop.instead as Texts) as unknown as T;

export function setupI18n(lang: Lang) {
  const shell = inShell();
  void i18n.use(initReactI18next).init({
    resources: { en: { translation: shell ? shellTexts(en) : en }, sv: { translation: shell ? shellTexts(sv) : sv } },
    lng: lang,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    initAsync: false,
    returnNull: false,
  });
  return i18n;
}

export default i18n;
