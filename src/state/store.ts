import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Faction, GameMode } from '../data/types.ts';
import type { TaskMark } from '../domain/quests.ts';
import type { ThemeId } from '../theme/themes.ts';
import type { EndingId } from '../data/story.ts';
import { migrateState } from './legacy.ts';
import {
  clampLevel,
  defaultSettings,
  EXPORT_VERSION,
  emptyProfile,
  MAX_SKILL_LEVEL,
  sanitizeState,
  timerKey,
  type Lang,
  type MapQuality,
  type Profile,
  type SavedState,
  type Timer,
} from './profile.ts';

export interface Store extends SavedState {
  setLang: (lang: Lang) => void;
  setTheme: (theme: ThemeId) => void;
  setMode: (mode: GameMode) => void;
  setQuality: (quality: MapQuality) => void;
  setOnboarded: (onboarded: boolean) => void;
  setFaction: (faction: Faction | null) => void;
  setLevel: (level: number) => void;
  /** Sets or clears marks for the active mode. `null` clears. A quest marked done or failed is no longer started. */
  markTasks: (marks: Record<string, TaskMark | null>) => void;
  /** Marks a quest of the active mode as started (accepted from the trader), or not. */
  setStarted: (taskId: string, on: boolean) => void;
  /** A character skill's level in the active mode; 0 removes it. */
  setSkill: (name: string, level: number) => void;
  /** A station's level, set by hand: it ends a countdown for another level of the station. */
  setStationLevel: (stationId: string, level: number) => void;
  /** Starts, changes or (with `null`) removes a countdown, in the active mode or the one given. */
  setTimer: (key: string, timer: Timer | null, mode?: GameMode) => void;
  /** Loyalty level with a trader; 1 (the start) is not stored. */
  setTraderLevel: (traderId: string, level: number) => void;
  setCollected: (key: string, count: number) => void;
  setStoryGoal: (goal: EndingId | null) => void;
  /** The option taken in a story decision; `null` clears it. */
  setStoryChoice: (decisionId: string, optionId: string | null) => void;
  setStoryCheck: (key: string, on: boolean) => void;
  /** Ticks or unticks an objective of the active mode. */
  toggleObjective: (objectiveId: string) => void;
  /** Replaces the progress of a mode (the active one by default), as a whole. */
  replaceProfile: (profile: Profile, mode?: GameMode) => void;
  resetProfile: (mode: GameMode) => void;
  replaceState: (state: SavedState) => void;
}

export const STORAGE_KEY = 'tarkovfieldbook';

export const useStore = create<Store>()(
  persist(
    (set) => {
      const update = (fn: (profile: Profile) => Profile) =>
        set((s) => ({ profiles: { ...s.profiles, [s.settings.mode]: fn(s.profiles[s.settings.mode]) } }));
      return {
        settings: defaultSettings(),
        profiles: { pvp: emptyProfile(), pve: emptyProfile(), seasonal: emptyProfile() },

        setLang: (lang) => set((s) => ({ settings: { ...s.settings, lang } })),
        setTheme: (theme) => set((s) => ({ settings: { ...s.settings, theme } })),
        setMode: (mode) => set((s) => ({ settings: { ...s.settings, mode } })),
        setQuality: (quality) => set((s) => ({ settings: { ...s.settings, quality } })),
        setOnboarded: (onboarded) => set((s) => ({ settings: { ...s.settings, onboarded } })),
        setFaction: (faction) => update((p) => ({ ...p, faction })),
        setLevel: (level) => update((p) => ({ ...p, level: clampLevel(level) })),
        markTasks: (marks) =>
          update((p) => {
            const tasks = { ...p.tasks };
            const started = { ...p.started };
            for (const [id, mark] of Object.entries(marks)) {
              if (mark) {
                tasks[id] = mark;
                delete started[id];
              } else delete tasks[id];
            }
            return { ...p, tasks, started };
          }),
        setStarted: (taskId, on) =>
          update((p) => {
            const started = { ...p.started };
            if (on) started[taskId] = true;
            else delete started[taskId];
            return { ...p, started };
          }),
        setSkill: (name, level) =>
          update((p) => {
            const skills = { ...p.skills };
            const n = Math.min(MAX_SKILL_LEVEL, Math.floor(level));
            if (n > 0) skills[name] = n;
            else delete skills[name];
            return { ...p, skills };
          }),
        setStationLevel: (stationId, level) =>
          update((p) => {
            const n = Math.max(0, Math.floor(level));
            const key = timerKey('build', stationId);
            if (!p.timers[key] || p.timers[key].level === n) return { ...p, hideout: { ...p.hideout, [stationId]: n } };
            const timers = { ...p.timers };
            delete timers[key];
            return { ...p, hideout: { ...p.hideout, [stationId]: n }, timers };
          }),
        setTimer: (key, timer, mode) =>
          set((s) => {
            const m = mode ?? s.settings.mode;
            const timers = { ...s.profiles[m].timers };
            if (timer) timers[key] = timer;
            else delete timers[key];
            return { profiles: { ...s.profiles, [m]: { ...s.profiles[m], timers } } };
          }),
        setTraderLevel: (traderId, level) =>
          update((p) => {
            const traders = { ...p.traders };
            if (level > 1) traders[traderId] = Math.floor(level);
            else delete traders[traderId];
            return { ...p, traders };
          }),
        setCollected: (key, count) =>
          update((p) => {
            const items = { ...p.items };
            if (count > 0) items[key] = Math.floor(count);
            else delete items[key];
            return { ...p, items };
          }),
        setStoryGoal: (goal) => update((p) => ({ ...p, story: { ...p.story, goal } })),
        setStoryChoice: (decisionId, optionId) =>
          update((p) => {
            const choices = { ...p.story.choices };
            if (optionId) choices[decisionId] = optionId;
            else delete choices[decisionId];
            return { ...p, story: { ...p.story, choices } };
          }),
        setStoryCheck: (key, on) =>
          update((p) => {
            const checks = { ...p.story.checks };
            if (on) checks[key] = true;
            else delete checks[key];
            return { ...p, story: { ...p.story, checks } };
          }),
        toggleObjective: (objectiveId) =>
          update((p) => {
            const objectives = { ...p.objectives };
            if (objectives[objectiveId]) delete objectives[objectiveId];
            else objectives[objectiveId] = true;
            return { ...p, objectives };
          }),
        replaceProfile: (profile, mode) => set((s) => ({ profiles: { ...s.profiles, [mode ?? s.settings.mode]: profile } })),
        resetProfile: (mode) => set((s) => ({ profiles: { ...s.profiles, [mode]: emptyProfile() } })),
        replaceState: (state) => set(() => state),
      };
    },
    {
      name: STORAGE_KEY,
      version: EXPORT_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): SavedState => ({ settings: s.settings, profiles: s.profiles }),
      // Progress from before version 2 gets the wiki's ids.
      migrate: (saved, version) => (version < 2 ? migrateState(sanitizeState(saved)) : (saved as SavedState)),
      // Saved data is checked like an imported file, so a damaged value cannot break the app.
      merge: (saved, current) => ({ ...current, ...sanitizeState(saved, current.settings) }),
    },
  ),
);

export const useProfile = () => useStore((s) => s.profiles[s.settings.mode]);
export const useSettings = () => useStore((s) => s.settings);
