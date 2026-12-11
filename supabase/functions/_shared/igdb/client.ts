/**
 * Minimal IGDB v4 client. Runtime-agnostic (Deno Edge Functions and Node scripts).
 *
 * - Twitch client-credentials OAuth, token cached in memory and refreshed on 401
 * - Requests serialised with a minimum gap → stays under IGDB's 4 req/s limit
 * - Retries 429 / 5xx with backoff
 *
 * Credentials are passed in. This module never reads env vars, so the secret stays
 * wherever the caller keeps it (Supabase secrets or a local .env), never in a client bundle.
 */

export interface IgdbCredentials {
  clientId: string;
  clientSecret: string;
}

export interface IgdbClient {
  /** One Apicalypse query. */
  query<T>(endpoint: string, body: string): Promise<T[]>;
  /** Pages through results (`limit`/`offset` are appended; don't include them). */
  queryAll<T>(endpoint: string, body: string, opts?: { pageSize?: number; maxPages?: number }): Promise<T[]>;
  /** Requests made so far (for logs / the preview report). */
  readonly requestCount: number;
}

const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const API_BASE = 'https://api.igdb.com/v4';
const MIN_GAP_MS = 280; // ≈3.5 req/s, a little under the 4 req/s limit
const MAX_RETRIES = 4;
export const IGDB_MAX_LIMIT = 500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class IgdbError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'IgdbError';
    this.status = status;
  }
}

export async function fetchAppToken(creds: IgdbCredentials): Promise<{ token: string; expiresAt: number }> {
  const url = new URL(TOKEN_URL);
  url.searchParams.set('client_id', creds.clientId);
  url.searchParams.set('client_secret', creds.clientSecret);
  url.searchParams.set('grant_type', 'client_credentials');
  const res = await fetch(url, { method: 'POST' });
  if (!res.ok) {
    // Never echo the URL: it contains the secret.
    throw new IgdbError(`Twitch token request failed (${res.status}): ${await res.text()}`, res.status);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  return { token: json.access_token, expiresAt: Date.now() + (json.expires_in - 60) * 1000 };
}

export function createIgdbClient(creds: IgdbCredentials): IgdbClient {
  if (!creds.clientId || !creds.clientSecret) throw new Error('IGDB credentials missing (IGDB_CLIENT_ID / IGDB_CLIENT_SECRET)');

  let token: { token: string; expiresAt: number } | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let lastRequestAt = 0;
  let requestCount = 0;

  async function getToken(force = false) {
    if (force || !token || Date.now() >= token.expiresAt) token = await fetchAppToken(creds);
    return token.token;
  }

  async function rawQuery<T>(endpoint: string, body: string): Promise<T[]> {
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      const wait = lastRequestAt + MIN_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = Date.now();
      requestCount++;

      const res = await fetch(`${API_BASE}/${endpoint}`, {
        method: 'POST',
        headers: {
          'Client-ID': creds.clientId,
          Authorization: `Bearer ${await getToken()}`,
          Accept: 'application/json',
          'Content-Type': 'text/plain',
        },
        body,
      });

      if (res.ok) return (await res.json()) as T[];
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        await getToken(true);
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      throw new IgdbError(`IGDB ${endpoint} failed (${res.status}): ${await res.text()}\nQuery: ${body}`, res.status);
    }
  }

  // Serialise every request through one queue so the rate limit holds under concurrency.
  function query<T>(endpoint: string, body: string): Promise<T[]> {
    const run = queue.then(() => rawQuery<T>(endpoint, body));
    queue = run.catch(() => undefined);
    return run;
  }

  async function queryAll<T>(endpoint: string, body: string, opts: { pageSize?: number; maxPages?: number } = {}) {
    const pageSize = Math.min(opts.pageSize ?? IGDB_MAX_LIMIT, IGDB_MAX_LIMIT);
    const maxPages = opts.maxPages ?? 40;
    const out: T[] = [];
    for (let page = 0; page < maxPages; page++) {
      const rows = await query<T>(endpoint, `${body.trim()} limit ${pageSize}; offset ${page * pageSize};`);
      out.push(...rows);
      if (rows.length < pageSize) return out;
    }
    throw new Error(`IGDB ${endpoint}: more than ${maxPages} pages; tighten the query`);
  }

  return {
    query,
    queryAll,
    get requestCount() {
      return requestCount;
    },
  };
}
