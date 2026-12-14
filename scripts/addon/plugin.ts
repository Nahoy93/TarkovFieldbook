/**
 * Packs the browser add-on (extension/: the chat's Morse code keys while the game has focus) into a zip
 * at build time, which the chat offers to download (src/app/morseKey.ts names it). The files go in a
 * folder of their own, for the browser's "Load unpacked". A small zip writer: deflated files, no
 * dates (the same files make the same zip), names in ASCII.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import type { Plugin } from 'vite';

/** The add-on's folder, and the zip's name and folder. */
export const ADDON_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../extension');
export const ADDON_ZIP = 'tarkovfieldbook-morse.zip';
const FOLDER = 'tarkovfieldbook-morse';

/** A zip of these files: each deflated, with a central directory at the end. */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const packed = deflateRawSync(file.data);
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(8, 8, true); // deflated
    local.setUint16(12, 0x21, true); // 1 Jan 1980
    local.setUint32(14, crc, true);
    local.setUint32(18, packed.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, packed);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true); // made by
    entry.setUint16(6, 20, true); // needed
    entry.setUint16(10, 8, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, packed.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + packed.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The add-on's files, in its folder, in a steady order. */
export const addonFiles = (dir = ADDON_DIR) =>
  readdirSync(dir)
    .sort()
    .map((name) => ({ name: `${FOLDER}/${name}`, data: new Uint8Array(readFileSync(join(dir, name))) }));

export const addon = (): Plugin => ({
  name: 'tfb-addon',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: ADDON_ZIP, source: zip(addonFiles()) });
  },
});
