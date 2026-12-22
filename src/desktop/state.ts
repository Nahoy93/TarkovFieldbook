/**
 * What the site knows of the Windows app it runs in (see bridge.ts): its version and a newer one
 * that is out, the game's two folders as the shell found them or the player chose them, and which
 * Morse keys work in the game. Nothing here is set in a browser.
 */
import { create } from 'zustand';
import { ask, inShell, updateReport, type Hello, type KeysReport, type ShellFolder, type UpdateReport } from './bridge.ts';

export type FolderKind = 'logs' | 'shots';

interface Desktop {
  /** The program's version, once the shell has said hello. */
  version: string | null;
  logs: ShellFolder | null;
  shots: ShellFolder | null;
  keys: KeysReport | null;
  /** The first start found the game's folders: the app offers to follow the game. */
  offer: boolean;
  /** The program can update itself (update.ts). */
  updates: boolean;
  /** A newer version of the program that is out. */
  newer: string | null;
  /** How many times the shell began to install that version. */
  tried: number;
  /** The app is working out whether to install the newer version by itself, or is installing it: it is not offered meanwhile. */
  updating: 'no' | 'deciding' | 'installing';
  /** The version the player said "later" to: it is not offered again until the app starts anew. */
  later: string | null;
}

const NOTHING: Desktop = { version: null, logs: null, shots: null, keys: null, offer: false, updates: false, newer: null, tried: 0, updating: 'no', later: null };

export const useDesktop = create<Desktop>(() => ({ ...NOTHING }));

/** Takes what the shell said of updates. */
export const tookUpdate = (report: UpdateReport) => useDesktop.setState({ updates: report.on, newer: report.version, tried: report.tried });

let greeting: Promise<Hello> | null = null;

/** Says hello to the shell, once: what it is, and the folders as they are now. */
export function hello(): Promise<Hello> {
  if (!greeting) {
    const pending = ask<Hello>('hello').then((h) => {
      useDesktop.setState({ version: h.version, logs: h.logs, shots: h.shots, keys: h.keys });
      tookUpdate(updateReport(h.update));
      return h;
    });
    pending.catch(() => {
      greeting = null;
    });
    greeting = pending;
  }
  return greeting;
}

/** The folder of a kind as the shell knows it now, or null in a browser or when the shell does not answer. */
export async function shellFolder(kind: FolderKind): Promise<ShellFolder | null> {
  if (!inShell()) return null;
  try {
    await hello();
    return useDesktop.getState()[kind];
  } catch {
    return null;
  }
}

/** The player picks a folder in Windows' own folder picker. Null: the picker was closed. */
export async function pickShellFolder(kind: FolderKind): Promise<ShellFolder | null> {
  const folder = await ask<ShellFolder | null>('pick', { kind });
  if (folder) useDesktop.setState({ [kind]: folder } as Partial<Desktop>);
  return folder;
}

/** Looks for a folder again; with `forget`, the player's own choice is dropped first. */
export async function findShellFolder(kind: FolderKind, forget = false): Promise<ShellFolder> {
  const folder = await ask<ShellFolder>('find', { kind, forget });
  useDesktop.setState({ [kind]: folder } as Partial<Desktop>);
  return folder;
}

/** For tests: nothing known of the shell again. */
export function resetDesktop() {
  greeting = null;
  useDesktop.setState({ ...NOTHING });
}
