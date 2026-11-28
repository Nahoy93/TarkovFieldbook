/**
 * A set of wiki pages that answers the API requests `fetchWiki` makes, without network: the sample
 * pages in fixtures/wiki (for tests and `npm run data:fixtures`) or a recording of the real wiki.
 */
import type { Get } from './wiki.ts';
import type { WikiPage } from './wiki-pages.ts';
import { titleKey } from './wikitext.ts';

export interface WikiStore {
  pages: WikiPage[];
  /** Pages that lead to another page. */
  redirects?: { from: string; to: string }[];
}

/**
 * Pages written one after another, each starting with "@page Title", optionally followed by
 * "@categories A, B" or "@redirect Target"; the rest up to the next "@page" is the page source.
 */
export function parseStoreText(source: string): WikiStore {
  const store: Required<WikiStore> = { pages: [], redirects: [] };
  let page: WikiPage | null = null;
  for (const line of source.split('\n')) {
    const start = /^@page\s+(.+?)\s*$/.exec(line);
    const categories = /^@categories\s+(.*?)\s*$/.exec(line);
    const redirect = /^@redirect\s+(.+?)\s*$/.exec(line);
    if (start) {
      page = { title: start[1], text: '', categories: [] };
      store.pages.push(page);
    } else if (page && categories && !page.text) {
      page.categories = categories[1].split(',').map((c) => c.trim()).filter(Boolean);
    } else if (page && redirect && !page.text) {
      store.redirects.push({ from: page.title, to: redirect[1] });
      store.pages.pop();
      page = null;
    } else if (page) {
      page.text += `${line}\n`;
    }
  }
  for (const p of store.pages) p.text = p.text.trim();
  return store;
}

/** Answers "list=categorymembers" and "prop=revisions|categories" queries the way the MediaWiki API does (formatversion 2). */
export function storeGet(store: WikiStore): Get & { seen: string[] } {
  const byKey = new Map(store.pages.map((p) => [titleKey(p.title), p]));
  const redirects = new Map((store.redirects ?? []).map((r) => [titleKey(r.from), r]));
  const seen: string[] = [];
  const get = async (url: string) => {
    seen.push(url);
    const params = new URL(url).searchParams;
    if (params.get('list') === 'categorymembers') {
      const category = (params.get('cmtitle') ?? '').replace(/^Category:/i, '');
      const members = store.pages.filter((p) => p.categories.some((c) => titleKey(c) === titleKey(category)));
      return { batchcomplete: true, query: { categorymembers: members.map((p) => ({ ns: 0, title: p.title })) } };
    }
    if (params.get('prop')?.includes('revisions')) {
      const titles = (params.get('titles') ?? '').split('|').filter(Boolean);
      const followed = titles.map((title) => ({ title, redirect: redirects.get(titleKey(title)) }));
      const pages = followed.map(({ title, redirect }) => {
        const page = byKey.get(titleKey(redirect?.to ?? title));
        if (!page) return { ns: 0, title: redirect?.to ?? title, missing: true };
        return {
          ns: 0,
          title: page.title,
          revisions: [{ slots: { main: { contentmodel: 'wikitext', content: page.text } } }],
          categories: page.categories.map((c) => ({ ns: 14, title: `Category:${c}` })),
        };
      });
      const redirected = followed.filter((f) => f.redirect).map((f) => ({ from: f.title, to: f.redirect?.to }));
      return { batchcomplete: true, query: { ...(redirected.length ? { redirects: redirected } : {}), pages } };
    }
    throw new Error(`unexpected wiki request: ${url}`);
  };
  return Object.assign(get, { seen });
}
