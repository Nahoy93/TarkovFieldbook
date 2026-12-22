// The start page: asks the shell where the site is and goes there. The first start needs the
// network; after it the site's own saved copy (its service worker) starts without one, so the page
// only checks the network when the site has never loaded here.
(() => {
  const sv = (navigator.language || '').toLowerCase().startsWith('sv');
  const TEXT = sv
    ? {
        starting: 'Startar …',
        trying: 'Försöker igen …',
        title: 'Appen behöver internet första gången',
        text: 'TarkovFieldbook hämtar sitt innehåll från nätet vid första starten. Sedan startar appen även utan nät.',
        again: 'Försök igen',
        broken: 'Appen kunde inte starta. Stäng den och starta den igen.',
        version: 'Version',
      }
    : {
        starting: 'Starting …',
        trying: 'Trying again …',
        title: 'The app needs the internet the first time',
        text: 'TarkovFieldbook gets its content from the net at the first start. After that the app starts without a network too.',
        again: 'Try again',
        broken: 'The app could not start. Close it and start it again.',
        version: 'Version',
      };
  /** How long the site gets to answer, and how often it is asked again while the page waits. */
  const PATIENCE = 6000;
  const EVERY = 5000;

  const $ = (id) => document.getElementById(id);
  document.documentElement.lang = sv ? 'sv' : 'en';
  $('status').textContent = TEXT.starting;
  $('offline-title').textContent = TEXT.title;
  $('offline-text').textContent = TEXT.text;
  $('again').textContent = TEXT.again;

  /** Whether the site answers. Its version.json is never a saved copy, so an answer means the network is there. */
  async function reachable(site) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), PATIENCE);
    try {
      await fetch(`${site}version.json?t=${Date.now()}`, { mode: 'no-cors', cache: 'no-store', signal: stop.signal });
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function start() {
    let info;
    try {
      info = await window.__TAURI_INTERNALS__.invoke('start_info');
    } catch {
      $('status').textContent = TEXT.broken;
      return;
    }
    $('version').textContent = `${TEXT.version} ${info.version}`;
    let busy = false;
    const go = async () => {
      if (busy) return;
      busy = true;
      $('again').disabled = true;
      if (!$('offline').hidden) $('status').textContent = TEXT.trying;
      if (info.seen || (await reachable(info.site))) {
        location.replace(info.site);
        return;
      }
      $('status').textContent = '';
      $('offline').hidden = false;
      $('again').disabled = false;
      busy = false;
    };
    $('again').addEventListener('click', () => void go());
    addEventListener('online', () => void go());
    setInterval(() => $('offline').hidden || void go(), EVERY);
    await go();
  }

  void start();
})();
