/**
 * Builds the game data snapshots the app reads: public/data/pvp.json and public/data/pve.json.
 *
 *   node scripts/fetch-data.ts                      fetch both modes from tarkov.dev
 *   node scripts/fetch-data.ts --mode pve           fetch one mode
 *   node scripts/fetch-data.ts --fixtures           build from the sample data in fixtures/raw (no network)
 *   node scripts/fetch-data.ts --if-missing         skip modes whose snapshot already exists
 *   node scripts/fetch-data.ts --fallback-fixtures  use the sample data if tarkov.dev cannot be reached
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { GameData, GameMode } from '../src/data/types.ts';
import { QueryError, request } from './data/graphql.ts';
import { fixtureData } from './data/fixtures.ts';
import { mergeEntities } from './data/merge.ts';
import { normalizeGameData, type RawData } from './data/normalize.ts';
import { DATA_LANG, PARTS, buildQuery, type Root } from './data/queries.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'data');
const MODES: GameMode[] = ['pvp', 'pve'];

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

type Send = (query: string) => Promise<{ data: Record<string, unknown>; warnings: string[] }>;

/** TARKOV_API_URL can point the script at another GraphQL endpoint, for example a mirror. */
const send: Send = (query) => request<Record<string, unknown>>(query, { endpoint: process.env.TARKOV_API_URL || undefined });

export async function fetchLive(mode: GameMode, query: Send = send): Promise<GameData> {
  const raw: Record<Root, unknown[]> = { tasks: [], traders: [], hideoutStations: [], maps: [] };
  const parts: Record<string, string> = {};

  for (const part of PARTS) {
    let failure = '';
    let ok = false;
    for (const fields of part.fields) {
      try {
        const { data, warnings } = await query(buildQuery(part, fields, mode));
        const rows = data[part.root];
        if (!Array.isArray(rows)) throw new QueryError(`"${part.root}" missing in response`);
        raw[part.root] = part.optional ? mergeEntities(raw[part.root], rows) : rows;
        parts[part.name] = warnings.length ? `ok, with API warnings: ${warnings.slice(0, 3).join('; ')}` : 'ok';
        ok = true;
        break;
      } catch (error) {
        failure = errorText(error);
        // Only a rejected query is worth retrying with the alternative field set.
        if (!(error instanceof QueryError)) break;
      }
    }
    if (!ok) {
      if (!part.optional) throw new Error(`required query "${part.name}" failed: ${failure}`);
      parts[part.name] = `failed: ${failure}`;
      console.warn(`  ! ${mode}: optional part "${part.name}" skipped (${failure})`);
    }
  }

  const data = normalizeGameData(raw as RawData, {
    mode,
    source: 'tarkov.dev',
    lang: DATA_LANG,
    fetchedAt: new Date().toISOString(),
    parts,
  });
  const empty = Object.entries(data.meta.counts).filter(([, count]) => count === 0);
  if (empty.length) throw new Error(`tarkov.dev returned no ${empty.map(([name]) => name).join(', ')}`);
  return data;
}

async function main() {
  const { values } = parseArgs({
    options: {
      mode: { type: 'string', multiple: true },
      fixtures: { type: 'boolean', default: false },
      'if-missing': { type: 'boolean', default: false },
      'fallback-fixtures': { type: 'boolean', default: false },
    },
  });

  const modes = (values.mode ?? MODES) as GameMode[];
  const unknown = modes.filter((m) => !MODES.includes(m));
  if (unknown.length) throw new Error(`unknown mode: ${unknown.join(', ')} (use pvp or pve)`);

  mkdirSync(OUT_DIR, { recursive: true });
  for (const mode of modes) {
    const out = join(OUT_DIR, `${mode}.json`);
    const shown = relative(ROOT, out);
    if (values['if-missing'] && existsSync(out)) {
      console.log(`${shown} exists, skipped`);
      continue;
    }

    let data: GameData;
    if (values.fixtures) {
      data = fixtureData(mode);
    } else {
      try {
        console.log(`Fetching ${mode} data from tarkov.dev…`);
        data = await fetchLive(mode);
      } catch (error) {
        if (!values['fallback-fixtures']) throw error;
        console.warn(`  ! could not fetch ${mode} data (${errorText(error)}), using sample data instead`);
        data = fixtureData(mode);
      }
    }

    writeFileSync(out, JSON.stringify(data));
    const { counts } = data.meta;
    console.log(
      `${shown}: ${counts.tasks} tasks, ${counts.traders} traders, ${counts.stations} stations, ${counts.maps} maps (${data.meta.source})`,
    );
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.error(`Data fetch failed: ${errorText(error)}`);
    console.error('No network? "npm run data:fixtures" builds the snapshots from sample data instead.');
    process.exitCode = 1;
  });
}
