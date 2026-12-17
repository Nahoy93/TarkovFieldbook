import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/saira-stencil-one/latin-400.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/more.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { installBackClose } from './app/back.ts';
import { asksQuietly, hasProgress, keepStorage, savedState } from './app/backup.ts';
import { setupPwa } from './app/pwa.ts';
import { loadNewer, watchUpdates } from './app/updates.ts';
import { followOtherWindows } from './app/windows.ts';
import { inShell } from './desktop/bridge.ts';
import { setupDesktop } from './desktop/setup.ts';
import { setupI18n } from './i18n/index.ts';
import { useStore } from './state/store.ts';

// The store has read saved settings from localStorage by now, so the first render uses the right language.
setupI18n(useStore.getState().settings.lang);

// After a new version is published, a page opened before it asks for parts that are gone: load the new
// version instead (once a minute at most, so a real network failure does not reload in a loop).
addEventListener('vite:preloadError', (event) => {
  const key = 'tarkovfieldbook.reloadedAt';
  const last = Number(sessionStorage.getItem(key) ?? 0);
  if (Date.now() - last < 60_000) return;
  event.preventDefault();
  sessionStorage.setItem(key, String(Date.now()));
  loadNewer();
});

// Back closes the open panel first.
installBackClose();

// Works without a network and can be installed as an app.
setupPwa();

// An app left open loads the newer build (new data every night) when it is back after a while, or offers it.
watchUpdates();

// An installed app and a browser tab read what the other saves, so neither writes over the other.
followOtherWindows();

// The Windows app: its shell reads the game's folders and hears the Morse keys in the game.
if (inShell()) setupDesktop();

// Ask the browser to keep the progress (where it answers without asking the player).
if (asksQuietly() && hasProgress(savedState())) void keepStorage();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
