/**
 * Checks an update's signature the way the installed program will, with Node's own cryptography
 * and nothing of Tauri's: a second opinion before a release is published. A signature that does
 * not check out here would be refused by every installed program.
 *
 * The format is minisign's, as Tauri writes it: the public key and the signature are each the
 * base64 of a few text lines. A signature covers the file (Ed25519 over its BLAKE2b hash) and,
 * with a second signature, its "trusted comment", which names the version it was made for.
 */
import { createHash, createPublicKey, verify } from 'node:crypto';

/** What goes before an Ed25519 public key's 32 bytes for Node to take it. */
const SPKI = Buffer.from('302a300506032b6570032100', 'hex');

const lines = (text) =>
  Buffer.from(String(text).trim(), 'base64')
    .toString('utf8')
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.length > 0);

/** A public key as tauri.conf.json holds it (plugins.updater.pubkey). */
export function publicKey(text) {
  const [comment, key, ...more] = lines(text);
  const raw = Buffer.from(key ?? '', 'base64');
  if (!comment?.startsWith('untrusted comment:') || more.length || raw.length !== 42 || raw.toString('latin1', 0, 2) !== 'Ed') {
    throw new Error('Not a public key as Tauri writes it.');
  }
  return { id: raw.subarray(2, 10), key: createPublicKey({ key: Buffer.concat([SPKI, raw.subarray(10)]), format: 'der', type: 'spki' }) };
}

/** A signature as a `.sig` file and latest.json hold it. */
export function signature(text) {
  const [comment, signed, trusted, global, ...more] = lines(text);
  const raw = Buffer.from(signed ?? '', 'base64');
  const all = Buffer.from(global ?? '', 'base64');
  const PREFIX = 'trusted comment: ';
  if (!comment?.startsWith('untrusted comment:') || !trusted?.startsWith(PREFIX) || more.length || raw.length !== 74 || all.length !== 64) {
    throw new Error('Not a signature as Tauri writes it.');
  }
  const said = trusted.slice(PREFIX.length);
  /** The trusted comment's fields: `timestamp:1\tfile:setup.exe\tversion:1.2.3`. */
  const fields = Object.fromEntries(
    said
      .split('\t')
      .filter((field) => field.includes(':'))
      .map((field) => [field.slice(0, field.indexOf(':')), field.slice(field.indexOf(':') + 1)]),
  );
  return { algorithm: raw.toString('latin1', 0, 2), id: raw.subarray(2, 10), signed: raw.subarray(10), said, global: all, fields };
}

/**
 * Checks `file`'s bytes against a signature and a public key. Returns what the signature says of
 * the file (`version`, `file`, `timestamp`), or throws with what is wrong.
 */
export function check(file, signatureText, publicKeyText) {
  const key = publicKey(publicKeyText);
  const sig = signature(signatureText);
  if (!sig.id.equals(key.id)) throw new Error('The signature was made with another key than the public key given.');
  // "ED": the file's hash is signed (what Tauri writes). "Ed": the file itself.
  const message = sig.algorithm === 'ED' ? createHash('blake2b512').update(file).digest() : sig.algorithm === 'Ed' ? file : null;
  if (!message) throw new Error(`An unknown kind of signature: ${sig.algorithm}`);
  if (!verify(null, message, key.key, sig.signed)) throw new Error('The signature does not fit the file.');
  if (!verify(null, Buffer.concat([sig.signed, Buffer.from(sig.said, 'utf8')]), key.key, sig.global)) {
    throw new Error('The signature’s trusted comment (which names the version) was changed.');
  }
  return sig.fields;
}
