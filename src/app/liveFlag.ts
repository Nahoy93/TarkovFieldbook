import { create } from 'zustand';
import type { LogsFolder } from './logsFolder.ts';

/**
 * Whether the app follows the game's log right now, and a remembered Logs folder it can follow again
 * with one click (the browser asks for its permission after a reload). It has a module of its own so
 * the app shell can show it without loading the log reader, which comes with the settings panel.
 */
export const useLive = create<{ on: boolean; resume: LogsFolder | null }>(() => ({ on: false, resume: null }));
