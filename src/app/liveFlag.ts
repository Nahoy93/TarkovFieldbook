import { create } from 'zustand';

/**
 * Whether the app follows the game's log right now. It has a module of its own so the app shell can
 * show it without loading the log reader, which comes with the settings panel.
 */
export const useLive = create<{ on: boolean }>(() => ({ on: false }));
