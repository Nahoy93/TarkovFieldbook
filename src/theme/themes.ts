/** The eight military-inspired styles. Colours live in src/styles/themes.css. */
export const THEMES = ['field', 'm90', 'woodland', 'urban', 'nightvision', 'desert', 'winter', 'daylight'] as const;
export type ThemeId = (typeof THEMES)[number];
export const DEFAULT_THEME: ThemeId = 'field';

export const isTheme = (value: unknown): value is ThemeId => THEMES.includes(value as ThemeId);
