/**
 * The guide pictures that look like a marked map (the file name or the caption says map or marked),
 * the maps each may show, and the interactive maps to match them with. No file reading here, so the
 * data step's checks and the app's tests can use it too; candidates.ts writes it to a file.
 */
import type { GameData, MapData } from '../../src/data/types.ts';

/** Map names in file names ("CustomsTentFlashDriveMap.png"). */
const FILE_MAPS: [RegExp, string][] = [
  [/customs/i, 'customs'],
  [/woods/i, 'woods'],
  [/shoreline/i, 'shoreline'],
  [/interchange/i, 'interchange'],
  [/reserve/i, 'reserve'],
  [/lighthouse/i, 'lighthouse'],
  [/streets/i, 'streets-of-tarkov'],
  [/factory/i, 'factory'],
  [/\blabs?\b|labs?(?=[A-Z_])/, 'the-lab'],
  [/ground ?zero|\bgz\b/i, 'ground-zero'],
  [/labyrinth/i, 'the-labyrinth'],
  [/icebreaker/i, 'icebreaker'],
  [/terminal/i, 'terminal'],
];

interface Candidate {
  url: string;
  file: string;
  quests: string[];
  captions: string[];
  maps: string[];
}

export function candidates(maps: MapData, modes: GameData[]) {
  // The maps each quest is on, in any mode.
  const questMaps = new Map<string, Set<string>>();
  for (const data of modes)
    for (const task of data.tasks) {
      const set = questMaps.get(task.id) ?? new Set<string>();
      if (task.mapId) set.add(task.mapId);
      for (const objective of task.objectives) for (const id of objective.mapIds) set.add(id);
      questMaps.set(task.id, set);
    }
  const planIds = new Set(maps.plans.map((p) => p.mapId));
  const byUrl = new Map<string, Candidate>();
  for (const [quest, pictures] of Object.entries(maps.pictures))
    for (const picture of pictures) {
      const file = decodeURIComponent(/\/images\/[0-9a-f]\/[0-9a-f]{2}\/([^/?]+)/.exec(picture.url)?.[1] ?? '');
      if (!(/map/i.test(file) || /marked|\bmap\b/i.test(picture.caption ?? ''))) continue;
      // The map the file name names, else the subsection's map, else the quest's maps, else all.
      const named = FILE_MAPS.filter(([re]) => re.test(file.replace(/_/g, ' '))).map(([, id]) => id);
      const fromQuest = picture.mapId ? [picture.mapId] : [...(questMaps.get(quest) ?? [])];
      let wanted = (named.length === 1 ? named : fromQuest).filter((m) => planIds.has(m));
      if (!wanted.length) wanted = [...planIds];
      const entry = byUrl.get(picture.url) ?? { url: picture.url, file, quests: [], captions: [], maps: [] };
      entry.quests.push(quest);
      if (picture.caption && !entry.captions.includes(picture.caption)) entry.captions.push(picture.caption);
      for (const m of wanted) if (!entry.maps.includes(m)) entry.maps.push(m);
      byUrl.set(picture.url, entry);
    }
  return {
    plans: maps.plans.map((p) => ({ mapId: p.mapId, image: p.image, width: p.width, height: p.height })),
    pictures: [...byUrl.values()],
  };
}
