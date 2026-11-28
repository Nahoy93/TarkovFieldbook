/** A smaller copy of a wiki picture: the wiki's image server scales on request (never up). */
export const wikiThumb = (url: string, width: number): string =>
  url.replace(/\/revision\/latest(?=\?|\/?$)/, `/revision/latest/scale-to-width-down/${width}`);
