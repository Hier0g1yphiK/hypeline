/**
 * Web Push, built on WebCrypto only, so it runs unchanged in Deno (Edge Functions) and
 * Node (tests, scripts).
 *
 *   - VAPID (RFC 8292): an ES256-signed JWT identifies our server to the push service.
 *   - Message encryption (RFC 8291, "aes128gcm"): only the subscribed browser can read
 *     the payload; the push service (Apple, Google, Mozilla) sees ciphertext.
 *
 * Key formats are the usual web-push ones:
 *   VAPID public key  = base64url of the 65-byte uncompressed P-256 point (also what the
 *                       browser's pushManager.subscribe() takes as applicationServerKey)
 *   VAPID private key = base64url of the 32-byte private scalar `d`
 */

export interface PushPayload {
  title: string;
  body: string;
  /** Opened when the notification is clicked (path within the app). */
  url?: string;
  /** A newer notification with the same tag replaces the older one. */
  tag?: string;
  icon?: string;
}

export interface PushTarget {
  endpoint: string;
  /** base64url, 65 bytes */
  p256dh: string;
  /** base64url, 16 bytes */
  auth: string;
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  /** "mailto:…" or "https://…": how push services can contact the sender. */
  subject: string;
}

type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();

// ── base64url ──────────────────────────────────────────────────────────────

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(s: string): Bytes {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

const utf8 = (s: string): Bytes => enc.encode(s) as Bytes;

/** JWK for a P-256 key from its raw public point (and optional private scalar). */
function p256Jwk(publicRaw: Uint8Array, d?: string): JsonWebKey {
  if (publicRaw.length !== 65 || publicRaw[0] !== 0x04) throw new Error('expected a 65-byte uncompressed P-256 public key');
  return {
    kty: 'EC',
    crv: 'P-256',
    x: b64urlEncode(publicRaw.slice(1, 33)),
    y: b64urlEncode(publicRaw.slice(33, 65)),
    ...(d ? { d } : {}),
    ext: true,
  };
}

// ── VAPID ──────────────────────────────────────────────────────────────────

export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: b64urlEncode(pub), privateKey: jwk.d! };
}

/**
 * `Authorization` header value for one push service.
 * @param endpoint the subscription endpoint (its origin is the JWT audience)
 */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, now = Date.now()): Promise<string> {
  const key = await crypto.subtle.importKey(
    'jwk',
    p256Jwk(b64urlDecode(vapid.publicKey), vapid.privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const header = b64urlEncode(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64urlEncode(
    utf8(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(now / 1000) + 12 * 60 * 60, // services reject > 24h
        sub: vapid.subject,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  // WebCrypto ECDSA output is already the raw r||s (64 bytes) that JWS ES256 wants.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(unsigned)));
  return `vapid t=${unsigned}.${b64urlEncode(sig)}, k=${vapid.publicKey}`;
}

// ── RFC 8291 encryption ────────────────────────────────────────────────────

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

const RECORD_SIZE = 4096;

export interface EncryptOptions {
  /** Test hooks: fixed salt and sender key pair (RFC 8291 test vector). */
  salt?: Bytes;
  senderKeys?: { publicKey: string; privateKey: string };
}

/** Encrypt one push message body (single aes128gcm record). */
export async function encryptPayload(plaintext: Uint8Array, target: Pick<PushTarget, 'p256dh' | 'auth'>, opts: EncryptOptions = {}): Promise<Bytes> {
  const uaPublic = b64urlDecode(target.p256dh);
  const authSecret = b64urlDecode(target.auth);

  let asPrivate: CryptoKey;
  let asPublic: Bytes;
  if (opts.senderKeys) {
    asPublic = b64urlDecode(opts.senderKeys.publicKey);
    asPrivate = await crypto.subtle.importKey('jwk', p256Jwk(asPublic, opts.senderKeys.privateKey), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }

  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));

  const ikm = await hkdf(authSecret, ecdhSecret, concat(utf8('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);

  // Single record: plaintext + 0x02 delimiter ("last record"), no padding.
  if (plaintext.length + 1 + 16 > RECORD_SIZE - 86) throw new Error('push payload too large');
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plaintext, new Uint8Array([2]))));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

// ── Sending ────────────────────────────────────────────────────────────────

export interface SendResult {
  status: number;
  ok: boolean;
  /** The subscription is dead (unsubscribed / expired): delete it. */
  gone: boolean;
  error?: string;
}

export async function sendPush(
  target: PushTarget,
  payload: PushPayload,
  vapid: VapidKeys,
  opts: { ttlSeconds?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; fetchImpl?: typeof fetch } = {},
): Promise<SendResult> {
  const body = await encryptPayload(utf8(JSON.stringify(payload)), target);
  const res = await (opts.fetchImpl ?? fetch)(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, vapid),
      TTL: String(opts.ttlSeconds ?? 24 * 60 * 60),
      Urgency: opts.urgency ?? 'normal',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
    },
    body,
  });
  const ok = res.status >= 200 && res.status < 300;
  return {
    status: res.status,
    ok,
    gone: res.status === 404 || res.status === 410,
    error: ok ? undefined : (await res.text().catch(() => '')).slice(0, 300),
  };
}
