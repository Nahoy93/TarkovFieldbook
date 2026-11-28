/**
 * json.tarkov.dev ships texts separately: a base document holds translation keys, a list of
 * JSONPath expressions (`translations`) saying where those keys are, and a language file
 * (for example tasks_en) maps each key to its text.
 */

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Turns a language file into one key → text map. Nested sections are flattened. */
export function dictionaryOf(doc: unknown): Map<string, string> {
  const dict = new Map<string, string>();
  const walk = (value: unknown) => {
    if (!isObject(value)) return;
    for (const [key, v] of Object.entries(value)) {
      if (typeof v === 'string') dict.set(key, v);
      else if (isObject(v)) walk(v);
    }
  };
  walk(doc);
  return dict;
}

type Token =
  | { kind: 'key'; key: string }
  | { kind: 'keys'; keys: string[] }
  | { kind: 'all' }
  | { kind: 'index'; index: number }
  | { kind: 'deep'; key: string };

/** Parses the JSONPath subset used for translations: $.a.b, .*, [*], [0], ['a'], ['a','b'], ..a. Filters are not supported. */
export function parsePath(path: string): Token[] | null {
  if (!path.startsWith('$')) return null;
  const tokens: Token[] = [];
  let i = 1;
  while (i < path.length) {
    const rest = path.slice(i);
    let m: RegExpMatchArray | null;
    if ((m = rest.match(/^\.\.([A-Za-z_$][\w$-]*)/))) {
      tokens.push({ kind: 'deep', key: m[1] });
    } else if ((m = rest.match(/^\.\*/)) || (m = rest.match(/^\[\*\]/))) {
      tokens.push({ kind: 'all' });
    } else if ((m = rest.match(/^\.([A-Za-z_$][\w$-]*)/))) {
      tokens.push({ kind: 'key', key: m[1] });
    } else if ((m = rest.match(/^\[(\d+)\]/))) {
      tokens.push({ kind: 'index', index: Number(m[1]) });
    } else if ((m = rest.match(/^\[\s*'([^']*)'\s*\]/)) || (m = rest.match(/^\[\s*"([^"]*)"\s*\]/))) {
      tokens.push({ kind: 'key', key: m[1] });
    } else if ((m = rest.match(/^\[\s*(?:'[^']*'|"[^"]*")(?:\s*,\s*(?:'[^']*'|"[^"]*"))+\s*\]/))) {
      const keys = [...m[0].matchAll(/'([^']*)'|"([^"]*)"/g)].map((k) => k[1] ?? k[2]);
      tokens.push({ kind: 'keys', keys });
    } else {
      return null;
    }
    i += m[0].length;
  }
  return tokens;
}

/** Calls `visit(container, key)` for every location the tokens point at. */
function locate(value: unknown, tokens: Token[], visit: (container: Obj | unknown[], key: string | number) => void) {
  if (tokens.length === 0) return;
  const [token, ...rest] = tokens;
  const step = (container: Obj | unknown[], key: string | number) => {
    if (rest.length === 0) visit(container, key);
    else locate((container as Record<string | number, unknown>)[key], rest, visit);
  };
  if (token.kind === 'key') {
    if (isObject(value) && token.key in value) step(value, token.key);
  } else if (token.kind === 'keys') {
    if (isObject(value)) for (const key of token.keys) if (key in value) step(value, key);
  } else if (token.kind === 'index') {
    if (Array.isArray(value) && token.index < value.length) step(value, token.index);
  } else if (token.kind === 'all') {
    if (Array.isArray(value)) value.forEach((_, index) => step(value, index));
    else if (isObject(value)) Object.keys(value).forEach((key) => step(value, key));
  } else {
    const descend = (node: unknown) => {
      if (Array.isArray(node)) node.forEach(descend);
      else if (isObject(node)) {
        for (const [key, child] of Object.entries(node)) {
          if (key === token.key) step(node, key);
          descend(child);
        }
      }
    };
    descend(value);
  }
}

export interface TranslateResult {
  /** Texts replaced. */
  applied: number;
  /** JSONPath expressions this parser could not read. */
  unsupported: string[];
}

/**
 * Replaces translation keys with texts, in place. Uses the document's JSONPath list; strings
 * that still look like keys afterwards ("<id> Name") are translated too, in case the list misses some.
 */
export function translateDocument(doc: unknown, dict: Map<string, string>): TranslateResult {
  let applied = 0;
  const unsupported: string[] = [];
  const replace = (container: Obj | unknown[], key: string | number) => {
    const target = container as Record<string | number, unknown>;
    const value = target[key];
    if (typeof value === 'string' && dict.has(value)) {
      target[key] = dict.get(value);
      applied += 1;
    } else if (Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (typeof entry === 'string' && dict.has(entry)) {
          value[index] = dict.get(entry);
          applied += 1;
        }
      });
    }
  };

  const paths = isObject(doc) && Array.isArray(doc.translations) ? doc.translations : [];
  for (const path of paths) {
    const tokens = typeof path === 'string' ? parsePath(path) : null;
    if (!tokens) {
      unsupported.push(String(path));
      continue;
    }
    locate(doc, tokens, replace);
  }

  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach((child, index) => {
        if (typeof child === 'string' && /\s/.test(child) && dict.has(child)) {
          node[index] = dict.get(child);
          applied += 1;
        } else walk(child);
      });
    } else if (isObject(node)) {
      for (const [key, child] of Object.entries(node)) {
        if (key === 'translations') continue;
        if (typeof child === 'string' && /\s/.test(child) && dict.has(child)) {
          node[key] = dict.get(child);
          applied += 1;
        } else walk(child);
      }
    }
  };
  if (dict.size) walk(doc);

  return { applied, unsupported };
}
