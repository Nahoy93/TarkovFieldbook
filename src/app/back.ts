/**
 * The browser's back button (and Android's back gesture) closes the open panel first, as in an app:
 * each panel that opens adds a step to the history, and going back closes the topmost one. Closing a
 * panel in the app (Esc, its close button) takes its step back out, so Back never needs two presses.
 */
import { useUI } from './ui.tsx';

type Layer = 'lightbox' | 'keys' | 'palette' | 'sheet';
/** Topmost first. */
const LAYERS: Layer[] = ['lightbox', 'keys', 'palette', 'sheet'];
const MARK = 'tfbLayer';

type UIState = ReturnType<typeof useUI.getState>;
const openLayers = (s: UIState) => LAYERS.filter((k) => (k === 'lightbox' ? !!s.lightbox : k === 'sheet' ? !!s.sheet : s[k]));

/** How many of our steps the history step is (0: a page's own step). */
const depthOf = (state: unknown) => (state && typeof state === 'object' && MARK in state ? Number((state as Record<string, unknown>)[MARK]) || 0 : 0);

/** Whether the current history step belongs to an open panel: a page change then takes its place. */
export const onPanelStep = () => typeof history !== 'undefined' && depthOf(history.state) > 0;

let pushed = 0;
let installed = false;

export function installBackClose() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  useUI.subscribe((s) => {
    const n = openLayers(s).length;
    while (pushed < n) {
      pushed++;
      history.pushState({ ...(history.state as object | null), [MARK]: pushed }, '');
    }
    if (n < pushed) {
      pushed = n;
      // Closed in the app: step back over our steps above it (that popstate finds nothing to close).
      // A page change in the same moment takes the panel's step itself (see go()), so look after it.
      queueMicrotask(() => {
        const above = depthOf(history.state) - pushed;
        if (above > 0) history.go(-above);
      });
    }
  });
  addEventListener('popstate', (e) => {
    const at = depthOf(e.state);
    if (at >= pushed) return;
    const s = useUI.getState();
    const close = openLayers(s).slice(0, pushed - at);
    pushed = at;
    s.set(Object.fromEntries(close.map((k) => [k, k === 'lightbox' ? null : false])));
  });
}
