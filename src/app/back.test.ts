// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { installBackClose, onPanelStep } from './back.ts';
import { go } from './route.ts';
import { useUI } from './ui.tsx';

/** Resolves at the next history step (the browser's Back, or the app stepping back itself). */
const popped = () => new Promise<void>((resolve) => addEventListener('popstate', () => resolve(), { once: true }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

beforeAll(() => installBackClose());

describe('the back button', () => {
  it('closes the open panel first, and the page stays', async () => {
    // A change of address is a history step of its own: let it pass first.
    location.hash = '#/quests';
    await settle();
    const start = history.length;
    useUI.getState().set({ palette: true });
    expect(history.length).toBe(start + 1);
    expect(onPanelStep()).toBe(true);

    const back = popped();
    history.back();
    await back;
    expect(useUI.getState().palette).toBe(false);
    expect(onPanelStep()).toBe(false);
    expect(location.hash).toBe('#/quests');
  });

  it('closes the topmost of two panels', async () => {
    useUI.getState().set({ sheet: 'settings' });
    useUI.getState().set({ lightbox: { src: 'x.png' } });
    const back = popped();
    history.back();
    await back;
    expect(useUI.getState().lightbox).toBeNull();
    expect(useUI.getState().sheet).toBe('settings');

    // Closed in the app, the panel's step goes too: Back is not needed twice.
    const stepped = popped();
    useUI.getState().set({ sheet: false });
    await stepped;
    expect(onPanelStep()).toBe(false);
  });

  it('lets a page opened from a panel take the panel’s step, in either order', async () => {
    location.hash = '#/';
    await settle();
    useUI.getState().set({ palette: true });
    const length = history.length;
    go('quests', 'debut');
    useUI.getState().set({ palette: false });
    await settle();
    expect(history.length).toBe(length);
    expect(location.hash).toBe('#/quests/debut');

    useUI.getState().set({ palette: true });
    useUI.getState().set({ palette: false });
    go('hideout');
    await settle();
    expect(location.hash).toBe('#/hideout');

    const back = popped();
    history.back();
    await back;
    expect(location.hash).toBe('#/quests/debut');
  });
});
