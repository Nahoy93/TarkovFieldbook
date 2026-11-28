import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang } from '../state/profile.ts';
import en from './en.ts';
import sv from './sv.ts';

export const LOCALES: Record<Lang, string> = { sv: 'sv-SE', en: 'en-GB' };

export function setupI18n(lang: Lang) {
  void i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, sv: { translation: sv } },
    lng: lang,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    initAsync: false,
    returnNull: false,
  });
  return i18n;
}

export default i18n;
