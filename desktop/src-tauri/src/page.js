// Runs in every page the window shows, before the page's own scripts. It gives the site one small
// object to talk to the shell with, so the site never names the framework the shell is built on:
// `invoke('hello')` asks for the command `bridge_hello`, and only `bridge_` commands can be asked
// for this way. Which of them a page may use is decided in the shell (capabilities/), not here.
// What happens in the game arrives as `tfb-shell` events on the window.
Object.defineProperty(window, '__tfbShell', {
  value: Object.freeze({
    invoke: (command, args) => window.__TAURI_INTERNALS__.invoke('bridge_' + command, args),
  }),
});
