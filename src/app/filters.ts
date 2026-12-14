import { create } from 'zustand';
import { isQuestSort, type QuestSort } from '../domain/quests.ts';
import type { StationStatus } from './model.ts';
import { go } from './route.ts';

/**
 * The hideout's status filter. It stays while the player looks at other pages, and the overview
 * sets it (its hideout figure opens the stations that can be built).
 */
export const useHideoutFilter = create<{
  status: StationStatus | null;
  set: (status: StationStatus | null) => void;
  /** The skills card is open (a station's skill requirement opens it). */
  skills: boolean;
  setSkills: (open: boolean) => void;
}>((set) => ({
  status: null,
  set: (status) => set({ status }),
  skills: false,
  setSkills: (skills) => set({ skills }),
}));

/* ---------- The quest list's filters ---------- */

export type Show = 'todo' | 'started' | 'locked' | 'done' | 'all';
/** Every quest (null), the quests of all running events ('*'), or one event's id. */
export type EventFilter = string | null;
export const ALL_EVENTS = '*';

/** The chosen order is remembered in this browser only; it is not part of the saved progress. */
export const SORT_KEY = 'tarkovfieldbook.questSort';
function savedSort(): QuestSort {
  try {
    const value = localStorage.getItem(SORT_KEY);
    return isQuestSort(value) ? value : 'trader';
  } catch {
    return 'trader';
  }
}

interface Filters {
  q: string;
  show: Show;
  trader: string | null;
  /** A map id, '' for every map, or 'none' for quests on any map. */
  mapId: string;
  kappa: boolean;
  lk: boolean;
  sort: QuestSort;
  event: EventFilter;
  set: (patch: Partial<Omit<Filters, 'set' | 'clear'>>) => void;
  clear: () => void;
}

/** The filters stay as they are while the player looks at other pages. */
export const useQuestFilters = create<Filters>((set) => ({
  q: '',
  show: 'todo',
  trader: null,
  mapId: '',
  kappa: false,
  lk: false,
  sort: savedSort(),
  event: null,
  set: (patch) => set(patch),
  clear: () => set({ q: '', trader: null, mapId: '', kappa: false, lk: false, event: null }),
}));

/** Opens the quest list with all of a collection's quests, the done ones too, and no other filter. */
export function showQuests(only: { kappa?: boolean; lk?: boolean }) {
  useQuestFilters.getState().set({ q: '', show: 'all', trader: null, mapId: '', event: null, kappa: false, lk: false, ...only });
  go('quests');
}
