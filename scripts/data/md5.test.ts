import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { md5 } from './md5.ts';

describe('md5', () => {
  it('matches the known digests', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('The quick brown fox jumps over the lazy dog')).toBe('9e107d9d372bb6826bd81d3542a419d6');
  });

  it('matches Node for file names of every length, with UTF-8 and quotes', () => {
    const names = ["Smuggler's_Boat.png", 'Ü_Ö_Å-ключ.png', 'EFT_Salewa-First-Aid-Kit_Icon_2.png'];
    for (let n = 0; n < 140; n++) names.push('x'.repeat(n));
    for (const name of names) expect(md5(name), name).toBe(createHash('md5').update(name).digest('hex'));
  });
});
