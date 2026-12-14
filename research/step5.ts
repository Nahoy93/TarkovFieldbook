/**
 * Temporary research for step 5 (where the player is, from a screenshot's name), run once in CI
 * because the sandbox cannot reach tarkov.dev. The owner allowed reading the extracts' positions
 * from tarkov.dev once, to calibrate the maps (14 Dec 2026). Reads only that: each map's extracts,
 * with their names, factions and positions in the game's coordinates, for the regular game mode.
 * The API first; tarkov.dev's static files if the API fails. Prints one JSON document between two
 * marker lines.
 */
import { dictionaryOf, GRAPHQL_URL, JSON_BASE } from '../scripts/data/game-ids.ts';
import { getJson, postJson } from '../scripts/data/http.ts';

type Json = Record<string, any>;
const QUERY = '{ maps { normalizedName name extracts { name faction position { x y z } } } }';

interface Extract {
  name: string;
  faction?: string;
  position: { x: number; y: number; z: number };
}
const out: { from?: string; errors: string[]; maps: { id: string; name: string; extracts: Extract[] }[] } = { errors: [], maps: [] };

const extractsOf = (map: Json, text: (s: string) => string): Extract[] =>
  ((map.extracts ?? []) as Json[])
    .filter((e) => e?.position && typeof e.position.x === 'number')
    .map((e) => ({ name: text(String(e.name ?? '')), ...(e.faction ? { faction: String(e.faction) } : {}), position: { x: e.position.x, y: e.position.y, z: e.position.z } }));

try {
  const body = (await postJson(GRAPHQL_URL, { query: QUERY }, { retries: 1 })) as Json;
  const maps = (body?.data?.maps ?? []) as Json[];
  if (maps.length) {
    out.from = GRAPHQL_URL;
    out.maps = maps.map((m) => ({ id: String(m.normalizedName), name: String(m.name), extracts: extractsOf(m, (s) => s) }));
  } else out.errors.push(`${GRAPHQL_URL}: ${JSON.stringify(body?.errors ?? 'no maps').slice(0, 300)}`);
} catch (error) {
  out.errors.push(`${GRAPHQL_URL}: ${String(error).slice(0, 300)}`);
}

if (!out.maps.length) {
  const file = async (url: string) => {
    try {
      return (await getJson(url, { retries: 1 })) as Json;
    } catch {
      return (await getJson(`${url}.json`, { retries: 1 })) as Json;
    }
  };
  try {
    const doc = await file(`${JSON_BASE}/regular/maps`);
    const dictionary = await file(`${JSON_BASE}/regular/maps_en`).then(dictionaryOf, () => new Map<string, string>());
    const text = (s: string) => dictionary.get(s) ?? s;
    const data = doc?.data ?? doc;
    const maps = (Array.isArray(data) ? data : Array.isArray(data?.maps) ? data.maps : Object.values(data?.maps ?? data ?? {})) as Json[];
    out.from = JSON_BASE;
    out.maps = maps.filter((m) => m && typeof m === 'object').map((m) => ({ id: String(m.normalizedName ?? m.id), name: text(String(m.name ?? '')), extracts: extractsOf(m, text) }));
  } catch (error) {
    out.errors.push(`${JSON_BASE}: ${String(error).slice(0, 300)}`);
  }
}

console.log(`maps: ${out.maps.length}, extracts: ${out.maps.reduce((n, m) => n + m.extracts.length, 0)}, from: ${out.from ?? 'nowhere'}`);
console.log('=== RESEARCH step5 START ===');
console.log(JSON.stringify(out));
console.log('=== RESEARCH step5 END ===');
