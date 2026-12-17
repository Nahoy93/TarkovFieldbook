/**
 * What the site knows of the Windows app it runs in (see bridge.ts): its version, the game's two
 * folders as the shell found them or the player chose them, and which Morse keys work in the game.
 * Nothing here is set in a browser.
 */
import { create } from 'zustand';
import { ask, inShell, type Hello, type KeysReport, type ShellFolder } from './bridge.ts';

export type FolderKind = 'logs' | 'shots';

interface Desktop {
  /** The program's version, once the shell has said hello. */
  version: string | null;
  logs: ShellFolder | null;
  shots: ShellFolder | null;
  keys: KeysReport | null;
  /** The first start found the game's folders: the app offers to follow the game. */
  offer: boolean;
}

export const useDesktop = create<Desktop>(() => ({ version: null, logs: null, shots: null, keys: null, offer: false }));

let greeting: Promise<Hello> | null = null;

/** Says hello to the shell, once: what it is, and the folders as they are now. */
export function hello(): Promise<Hello> {
  if (!greeting) {
    const pending = ask<Hello>('hello').then((h) => {
      useDesktop.setState({ version: h.version, logs: h.logs, shots: h.shots, keys: h.keys });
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
  useDesktop.setState({ version: null, logs: null, shots: null, keys: null, offer: false });
}
