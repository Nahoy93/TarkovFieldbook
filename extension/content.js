// TarkovFieldbook Morse, in the app's page: passes the add-on's keys from its background to the page,
// and says hello, so the chat can tell that the add-on is there (src/app/morseKey.ts listens).
const ADDON = 'tarkovfieldbook-addon';
const say = (message) => window.postMessage({ source: ADDON, ...message }, location.origin);
const hello = () => say({ type: 'hello', version: chrome.runtime.getManifest().version });

chrome.runtime.onMessage.addListener((message) => {
  if (message && ['dot', 'dash', 'send'].includes(message.morse)) say({ type: message.morse });
});
// The page asks when it starts after this did.
window.addEventListener('message', (e) => {
  if (e.source === window && e.data && e.data.source === 'tarkovfieldbook-page' && e.data.type === 'hello') hello();
});
hello();
