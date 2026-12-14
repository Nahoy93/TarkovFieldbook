// TarkovFieldbook Morse: Chrome hears the add-on's keys while the game has focus ("global" commands,
// which Chrome allows as Ctrl+Shift and a digit), and this passes each one to the app's window the
// player used last, where the chat turns the dots and dashes into letters (src/app/morseKey.ts).
const APP = 'https://nahoy93.github.io/TarkovFieldbook/*';
const KEYS = ['dot', 'dash', 'send'];

async function pass(command) {
  const tabs = await chrome.tabs.query({ url: APP });
  if (!tabs.length) return;
  // One window only: two would each take the letters, and both would send.
  const tab = tabs.reduce((a, b) => ((b.lastAccessed ?? 0) > (a.lastAccessed ?? 0) ? b : a));
  await chrome.tabs.sendMessage(tab.id, { morse: command }).catch(() => undefined);
}

chrome.commands.onCommand.addListener((command) => {
  if (KEYS.includes(command)) void pass(command);
});
