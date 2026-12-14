import { describe, expect, it } from 'vitest';
import { encode } from 'uqr';
import { qrPath } from './qrcode.ts';

describe('QR codes', () => {
  it('draws every dark square of the code, a row run at a time', () => {
    const text = 'https://nahoy93.github.io/TarkovFieldbook/#/friend/aaaaaaaaaaaaaaaaaaaaaa.' + 'k'.repeat(43);
    const { size, d } = qrPath(text);
    const qr = encode(text, { ecc: 'M', border: 2 });
    expect(size).toBe(qr.size);
    // The finder square in the top left corner starts two squares in (the border), seven wide.
    expect(d.startsWith('M2 2h7v1h-7z')).toBe(true);
    // The runs cover exactly the dark squares.
    const dark = qr.data.flat().filter(Boolean).length;
    const drawn = [...d.matchAll(/h(\d+)v1/g)].reduce((n, m) => n + Number(m[1]), 0);
    expect(drawn).toBe(dark);
  });
});
