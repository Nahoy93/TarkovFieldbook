/**
 * The Morse keys in the game (the Windows app). The shell asks Windows for the three fixed keys
 * (Ctrl+Shift+1 a dot, 2 a dash, 3 send, as the browser add-on has them) and for the player's own
 * Morse key and send key, and passes each press here, whatever program has the focus. A key of the
 * player's own that types (a letter, say) is never taken from other programs: it works in the app's
 * window only, as in a browser.
 *
 * The keys are taken only while the player chats with someone, and can be turned off in the chat.
 */
import { isChoosing, keyDown, keyUp, sendDraft, sign } from '../app/morseKey.ts';
import { syncServer } from '../sync/api.ts';
import { useChatPrefs } from '../sync/chatState.ts';
import { useSync } from '../sync/state.ts';
import { ask, onShell, pageTime, type KeysReport } from './bridge.ts';
import { useDesktop } from './state.ts';

/** Whether the player has anyone to chat with: only then are keys taken from other programs. */
const chatting = () => !!syncServer() && (useSync.getState().shares.length > 0 || useSync.getState().friends.length > 0);

/** The keys the shell is asked for: none while a key is being chosen, so the next key pressed reaches the chat. */
export function wantedKeys(): { on: boolean; morse?: string; send?: string } {
  const { gameKeys, morseKey, sendKey } = useChatPrefs.getState();
  if (!gameKeys || !chatting() || isChoosing()) return { on: false };
  return { on: true, ...(morseKey && { morse: morseKey.code }), ...(sendKey && { send: sendKey.code }) };
}

let asked: string | null = null;
let queue: Promise<void> = Promise.resolve();

/** Tells the shell which keys are wanted now, when that changed, and keeps what became of them. */
export function applyKeys(): Promise<void> {
  queue = queue.then(async () => {
    const want = wantedKeys();
    const key = JSON.stringify(want);
    if (key === asked) return;
    try {
      useDesktop.setState({ keys: await ask<KeysReport>('keys', { want }) });
      asked = key;
    } catch {
      // Asked again with the next change.
      asked = null;
    }
  });
  return queue;
}

let down = false;

/** Whether the Morse key is held down in the game now: it comes up when the shell says so, not when the app's window loses the focus. */
export const heldInGame = () => down;

/** Hears the keys the shell passes on. Returns how to stop. */
export function listenKeys(onSend: (result: 'sent' | 'empty' | 'unsent') => void): () => void {
  const off = onShell((e) => {
    if (e.t !== 'key') return;
    const at = pageTime(e.at);
    if (e.id === 'morse') {
      down = e.down;
      if (e.down) keyDown(at);
      else keyUp(at);
    } else if (!e.down) return;
    else if (e.id === 'send') void sendDraft().then(onSend);
    else sign(e.id === 'dot' ? '.' : '-', at);
  });
  return () => {
    off();
    down = false;
  };
}

/** For tests: nothing asked of the shell yet. */
export function resetKeys() {
  asked = null;
  queue = Promise.resolve();
  down = false;
}
