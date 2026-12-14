import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { addon, ADDON_DIR, ADDON_ZIP, addonFiles, zip } from './plugin.ts';

/** The files in a zip, read back as an unzip program would: from the central directory at its end. */
function unzip(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = [];
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const [method, crc, packed, size] = [view.getUint16(at + 10, true), view.getUint32(at + 16, true), view.getUint32(at + 20, true), view.getUint32(at + 24, true)];
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const local = view.getUint32(at + 42, true);
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    // The file's own header says the same as the directory, as a strict unzip program checks.
    expect([view.getUint16(local + 8, true), view.getUint32(local + 14, true), view.getUint32(local + 18, true), view.getUint32(local + 22, true)]).toEqual([method, crc, packed, size]);
    expect(new TextDecoder().decode(bytes.subarray(local + 30, local + 30 + view.getUint16(local + 26, true)))).toBe(name);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    expect(method).toBe(8);
    const data = new Uint8Array(inflateRawSync(bytes.subarray(start, start + packed)));
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(crc);
    files.push({ name, data });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

const manifest = JSON.parse(readFileSync(join(ADDON_DIR, 'manifest.json'), 'utf8'));
const source = (file: string) => readFileSync(join(ADDON_DIR, file), 'utf8');
/** A name the app gives the add-on's zip or messages (src/app/morseKey.ts, read as text: it is the browser's code). */
const app = readFileSync(new URL('../../src/app/morseKey.ts', import.meta.url), 'utf8');
const named = (name: string) => new RegExp(`export const ${name} = '([\\w.-]+)';`).exec(app)?.[1];

describe("the browser add-on for the chat's Morse code keys", () => {
  it('is packed in a zip that unpacks to the same files, in a folder of their own', () => {
    const files = addonFiles();
    expect(files.map((f) => f.name)).toEqual(['README.md', 'background.js', 'content.js', 'icon.png', 'manifest.json'].map((f) => `tarkovfieldbook-morse/${f}`));
    const packed = zip(files);
    expect(unzip(packed)).toEqual(files);
    // The same files make the same zip.
    expect(zip(addonFiles())).toEqual(packed);
    expect(unzip(zip([]))).toEqual([]);
  });

  it('is offered by the chat under the name the build gives it', () => {
    expect(named('ADDON_ZIP')).toBe(ADDON_ZIP);
    const emitted: { fileName: string; source: Uint8Array }[] = [];
    const plugin = addon();
    (plugin.generateBundle as (this: unknown) => void).call({ emitFile: (file: { fileName: string; source: Uint8Array }) => emitted.push(file) });
    expect(emitted.map((f) => f.fileName)).toEqual([ADDON_ZIP]);
    expect(unzip(emitted[0].source).map((f) => f.name)).toContain('tarkovfieldbook-morse/manifest.json');
  });

  it("has a dot, a dash and send on Ctrl+Shift and a digit, which Chrome hears while the game has focus", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    // The Chrome Web Store's limit, and Chrome's for global keys: Ctrl+Shift and a digit, four at most.
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    const commands = Object.entries(manifest.commands) as [string, { suggested_key: { default: string }; global: boolean }][];
    expect(commands.map(([name]) => name)).toEqual(['dot', 'dash', 'send']);
    expect(commands.map(([, c]) => c.suggested_key.default)).toEqual(['Ctrl+Shift+1', 'Ctrl+Shift+2', 'Ctrl+Shift+3']);
    expect(commands.every(([, c]) => c.global === true)).toBe(true);
    expect(source('background.js')).toContain("const KEYS = ['dot', 'dash', 'send'];");
  });

  it("runs only on the app's pages, and speaks to the page as the page listens", () => {
    const APP = 'https://nahoy93.github.io/TarkovFieldbook/*';
    expect(manifest.content_scripts).toEqual([{ matches: [APP], js: ['content.js'] }]);
    expect(manifest.host_permissions).toEqual([APP]);
    expect(manifest.permissions).toBeUndefined();
    expect(source('background.js')).toContain(`const APP = '${APP}';`);
    expect(source('content.js')).toContain(`const ADDON = '${named('ADDON')}';`);
    expect(source('content.js')).toContain(`e.data.source === '${named('PAGE')}'`);
    expect([named('ADDON'), named('PAGE')]).toEqual(['tarkovfieldbook-addon', 'tarkovfieldbook-page']);
  });
});
