import { create } from 'zustand';
import type { StationStatus } from './model.ts';

/**
 * The hideout's status filter. It stays while the player looks at other pages, and the overview
 * sets it (its hideout figure opens the stations that can be built).
 */
export const useHideoutFilter = create<{ status: StationStatus | null; set: (status: StationStatus | null) => void }>((set) => ({
  status: null,
  set: (status) => set({ status }),
}));
