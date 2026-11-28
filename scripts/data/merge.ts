/**
 * Deep merge of API responses that were fetched in parts.
 * Arrays of objects are matched by `id`, then by `level` (hideout levels), then by `item.id`.
 */

type Obj = Record<string, unknown>;

const isObject = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function keyOf(value: unknown): string | undefined {
  if (!isObject(value)) return undefined;
  if (typeof value.id === 'string' || typeof value.id === 'number') return `id:${value.id}`;
  if (typeof value.level === 'number') return `level:${value.level}`;
  if (isObject(value.item) && typeof value.item.id === 'string') return `item:${value.item.id}`;
  return undefined;
}

function mergeArrays(base: unknown[], extra: unknown[]): unknown[] {
  const keyed = base.every((v) => keyOf(v) !== undefined) && extra.every((v) => keyOf(v) !== undefined);
  if (!keyed) return extra;

  const byKey = new Map<string, unknown>();
  for (const value of extra) byKey.set(keyOf(value)!, value);

  const merged = base.map((value) => {
    const key = keyOf(value)!;
    if (!byKey.has(key)) return value;
    const match = byKey.get(key);
    byKey.delete(key);
    return mergeValue(value, match);
  });
  return [...merged, ...byKey.values()];
}

export function mergeValue(base: unknown, extra: unknown): unknown {
  if (extra === undefined || extra === null) return base ?? extra;
  if (Array.isArray(base) && Array.isArray(extra)) return mergeArrays(base, extra);
  if (isObject(base) && isObject(extra)) {
    const out: Obj = { ...base };
    for (const [key, value] of Object.entries(extra)) {
      out[key] = key in out ? mergeValue(out[key], value) : value;
    }
    return out;
  }
  return extra;
}

/** Merge one optional part (a list of entities) into the list fetched so far. Entries without an id are dropped. */
export function mergeEntities(base: unknown[], part: unknown[]): unknown[] {
  const withId = (value: unknown) => keyOf(value)?.startsWith('id:') ?? false;
  return mergeArrays(base.filter(withId), part.filter(withId));
}
