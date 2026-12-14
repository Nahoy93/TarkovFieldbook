/**
 * The encryption of what is shared: the app encrypts the progress before it leaves the browser, with
 * a key that only the links carry, so the sync server keeps text it cannot read. AES-GCM with a
 * 256-bit key and a new 96-bit nonce per text; the JSON is gzipped first where the browser can.
 */

const FORMAT_GZIP = 1;
const FORMAT_PLAIN = 2;

export function toBase64Url(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const plain = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) bytes[i] = plain.charCodeAt(i);
  return bytes;
}

/** Random bytes as base64url: 16 bytes make an id or a token (22 characters), 32 a key (43). */
export const randomText = (bytes = 16) => toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
export const newKey = () => randomText(32);

const cryptoKey = (key: string, use: KeyUsage) => crypto.subtle.importKey('raw', fromBase64Url(key), 'AES-GCM', false, [use]);

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Response(new Response(bytes).body!.pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** A value as encrypted text: the format, the nonce, then the encrypted (gzipped) JSON. */
export async function seal(key: string, value: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  const gzip = typeof CompressionStream === 'function';
  const plain = gzip ? await pipe(json, new CompressionStream('gzip')) : json;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cryptoKey(key, 'encrypt'), plain));
  const out = new Uint8Array(1 + iv.length + sealed.length);
  out[0] = gzip ? FORMAT_GZIP : FORMAT_PLAIN;
  out.set(iv, 1);
  out.set(sealed, 1 + iv.length);
  return toBase64Url(out);
}

/** The value in an encrypted text; throws when the key is wrong or the text damaged. */
export async function unseal(key: string, text: string): Promise<unknown> {
  const bytes = fromBase64Url(text);
  const format = bytes[0];
  if (format !== FORMAT_GZIP && format !== FORMAT_PLAIN) throw new Error('unknown format');
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(1, 13) }, await cryptoKey(key, 'decrypt'), bytes.slice(13)));
  const json = format === FORMAT_GZIP ? await pipe(plain, new DecompressionStream('gzip')) : plain;
  return JSON.parse(new TextDecoder().decode(json));
}
