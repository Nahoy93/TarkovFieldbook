import { describe, expect, it } from 'vitest';
import { contentPolicy, syncOrigin } from '../vite.config.ts';

const part = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((p) => p.startsWith(`${name} `))
    ?.split(' ')
    .slice(1);

describe('the built site’s content security policy', () => {
  it('lets the page ask only the site itself, and the sync server when the build has one', () => {
    expect(part(contentPolicy(), 'connect-src')).toEqual(["'self'"]);
    expect(part(contentPolicy('https://sync.test'), 'connect-src')).toEqual(["'self'", 'https://sync.test', 'wss://sync.test']);
  });

  it('never names the Windows app’s own addresses, so the app’s shell is asked by message', () => {
    // A call sent to ipc: or http://ipc.localhost tells the shell only the page's origin. The shell
    // lets in this site's path alone (desktop/src-tauri/capabilities/site.json), so it would refuse
    // every call, and the app would follow nothing. Blocked by this policy, the call goes as a
    // message, which carries the page's whole address.
    for (const policy of [contentPolicy(), contentPolicy('https://sync.test')]) {
      expect(policy).not.toMatch(/\bipc:/);
      expect(policy).not.toContain('ipc.localhost');
      expect(part(policy, 'default-src')).toEqual(["'self'"]);
    }
  });

  it('takes the sync server’s origin from its address, which must be https except on this computer', () => {
    expect(syncOrigin(undefined)).toBe('');
    expect(syncOrigin(' https://sync.test/v1/ ')).toBe('https://sync.test');
    expect(syncOrigin('http://localhost:8787')).toBe('http://localhost:8787');
    expect(() => syncOrigin('http://sync.test')).toThrow();
  });
});
