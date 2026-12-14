/**
 * Step 1 of making scripts/data/guide-places.json (see README.md here): the guide pictures that look
 * like a marked map (the file name or the caption says map or marked), the maps each may show, and
 * the interactive maps to match them with. Reads public/data, so run `npm run data` first.
 *
 *   node scripts/guide-places/candidates.ts out/candidates.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameData, MapData } from '../../src/data/types.ts';
import { candidates } from './pictures.ts';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data');
const read = <T>(name: string): T => JSON.parse(readFileSync(join(DATA, name), 'utf8')) as T;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) throw new Error('Usage: node scripts/guide-places/candidates.ts out/candidates.json');
  const result = candidates(read<MapData>('maps.json'), ['pvp.json', 'pve.json', 'seasonal.json'].map((name) => read<GameData>(name)));
  writeFileSync(out, JSON.stringify(result));
  console.log(`${out}: ${result.pictures.length} pictures, ${result.pictures.reduce((n, p) => n + p.maps.length, 0)} picture and map pairs`);
}
