import { describe, expect, it } from 'vitest';
import { fromBase64Url, newKey, randomText, seal, toBase64Url, unseal } from './crypto.ts';

describe('encryption of what is shared', () => {
  it('reads back what it sealed, only with the same key', async () => {
    const key = newKey();
    const value = { name: 'Johan', profiles: { pvp: { tasks: { debut: 'done' } } }, text: 'åäö ✓' };
    const sealed = await seal(key, value);
    expect(sealed).toMatch(/^[\w-]+$/);
    expect(sealed).not.toContain('debut');
    expect(await unseal(key, sealed)).toEqual(value);
    await expect(unseal(newKey(), sealed)).rejects.toThrow();
    // A new nonce each time: the same value never gives the same text.
    expect(await seal(key, value)).not.toBe(sealed);
  });

  it('packs a large profile small', async () => {
    const tasks = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`quest-number-${i}`, 'done']));
    const sealed = await seal(newKey(), { tasks });
    expect(JSON.stringify(tasks).length).toBeGreaterThan(10_000);
    expect(sealed.length).toBeLessThan(4_000);
  });

  it('makes ids, tokens and keys of the right length', () => {
    expect(randomText()).toMatch(/^[\w-]{22}$/);
    expect(newKey()).toMatch(/^[\w-]{43}$/);
    const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255]);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
  });
});
