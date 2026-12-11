import { describe, expect, it } from 'vitest';
import { b64urlDecode, b64urlEncode, encryptPayload, generateVapidKeys, sendPush, vapidAuthorization } from './webpush.ts';

type B = Uint8Array<ArrayBuffer>;
const utf8 = (s: string) => new TextEncoder().encode(s) as B;

/** Receiver side of RFC 8291, to prove what we encrypt can be decrypted. */
async function decrypt(body: B, uaPublicRaw: B, uaPrivate: CryptoKey, authSecret: B): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, uaPrivate, 256));
  const hk = async (s: B, ikm: B, info: B, n: number) =>
    new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: s, info },
        await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
        n * 8,
      ),
    );
  const info = new Uint8Array([...utf8('WebPush: info\0'), ...uaPublicRaw, ...asPublic]);
  const ikm = await hk(authSecret, ecdh, info, 32);
  const cek = await hk(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  expect(plain.at(-1)).toBe(2); // last-record delimiter
  return new TextDecoder().decode(plain.slice(0, -1));
}

async function browserSubscription() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { pair, raw, auth, target: { endpoint: 'https://push.example.net/sub/abc', p256dh: b64urlEncode(raw), auth: b64urlEncode(auth) } };
}

describe('encryptPayload (RFC 8291)', () => {
  it('matches the RFC 8291 Appendix A test vector exactly', async () => {
    const body = await encryptPayload(
      utf8('When I grow up, I want to be a watermelon'),
      {
        p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
      {
        salt: b64urlDecode('DGv6ra1nlYgDCS1FRnbzlw'),
        senderKeys: {
          publicKey: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
          privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
        },
      },
    );
    expect(b64urlEncode(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('round-trips with a fresh browser key pair', async () => {
    const sub = await browserSubscription();
    const msg = JSON.stringify({ title: 'Fable', body: 'Out today 🎮' });
    const body = await encryptPayload(utf8(msg), sub.target);
    expect(await decrypt(body, sub.raw, sub.pair.privateKey, sub.auth)).toBe(msg);
  });

  it('refuses payloads that would not fit one record', async () => {
    const sub = await browserSubscription();
    await expect(encryptPayload(new Uint8Array(4000), sub.target)).rejects.toThrow(/too large/);
  });
});

describe('VAPID', () => {
  it('signs a JWT for the endpoint origin that verifies with the public key', async () => {
    const keys = await generateVapidKeys();
    expect(b64urlDecode(keys.publicKey)).toHaveLength(65);
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/xyz', { ...keys, subject: 'mailto:ops@example.com' }, Date.UTC(2027, 0, 1));
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
    expect(m).not.toBeNull();
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(m[2]!)));
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: Date.UTC(2027, 0, 1) / 1000 + 43200, sub: 'mailto:ops@example.com' });
    expect(m[4]).toBe(keys.publicKey);

    const raw = b64urlDecode(keys.publicKey);
    const pub = await crypto.subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64urlDecode(m[3]!), utf8(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });
});

describe('sendPush', () => {
  it('posts an encrypted body with the right headers and flags dead subscriptions', async () => {
    const sub = await browserSubscription();
    const keys = { ...(await generateVapidKeys()), subject: 'mailto:ops@example.com' };
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response('', { status: 410 });
    }) as unknown as typeof fetch;

    const r = await sendPush(sub.target, { title: 'T', body: 'B', url: '/game/1' }, keys, { fetchImpl: fake });
    expect(r).toMatchObject({ status: 410, ok: false, gone: true });
    const h = seen!.init.headers as Record<string, string>;
    expect(seen!.url).toBe(sub.target.endpoint);
    expect(h['Content-Encoding']).toBe('aes128gcm');
    expect(h.TTL).toBe('86400');
    expect(h.Authorization).toMatch(/^vapid t=.+, k=/);
    const text = await decrypt(seen!.init.body as B, sub.raw, sub.pair.privateKey, sub.auth);
    expect(JSON.parse(text)).toEqual({ title: 'T', body: 'B', url: '/game/1' });
  });
});
