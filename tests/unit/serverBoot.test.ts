/**
 * CRYPTORA — Backend boot smoke test (items 2 & 3).
 *
 * Imports the REAL server/app.js and calls the REAL createApp().
 * Fails if a runtime dependency is missing, the app cannot be assembled,
 * or a middleware import is broken — i.e. exactly the ERR_MODULE_NOT_FOUND
 * class of defect that slipped through before.
 *
 * No function is copied or re-implemented here.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { HttpClient } from '../helpers/httpHarness';

// Keep rate limiting out of the way for the whole suite (config.js reads env at load).
process.env.LOGIN_RATE_LIMIT = '100000';
process.env.REGISTER_RATE_LIMIT = '100000';
process.env.API_RATE_LIMIT = '1000000';
process.env.SESSION_STORE = 'memory';

const { createApp } = await import('../../server/app.js');
const { __setPoolForTests } = await import('../../server/db/pool.js');
const { MemoryDb } = await import('../helpers/memoryDb');
const { listen } = await import('../helpers/httpHarness');

describe('backend boot — real createApp()', () => {
  it('imports server/app.js without a missing runtime dependency', async () => {
    // Reaching this far already proves the module graph resolves.
    const mod = await import('../../server/app.js');
    expect(typeof mod.createApp).toBe('function');
  });

  it('assembles an Express app (no middleware import failure)', () => {
    __setPoolForTests(new MemoryDb().asPool());
    const app = createApp({ sessionStore: 'memory' });
    expect(app).toBeDefined();
    expect(typeof (app as unknown as { listen: unknown }).listen).toBe('function');
    expect(typeof (app as unknown as { use: unknown }).use).toBe('function');
  });

  it('refuses the MemoryStore under NODE_ENV=production (no silent fallback)', async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      // config.js captured NODE_ENV at first load, so reload the module graph.
      vi.resetModules();
      const fresh = await import('../../server/app.js');
      expect(() => fresh.createApp({ sessionStore: 'memory' })).toThrow(/not permitted when NODE_ENV=production/);
    } finally {
      process.env.NODE_ENV = prev;
      vi.resetModules();
    }
  });

  it('rejects an unknown SESSION_STORE value', () => {
    expect(() =>
      createApp({ sessionStore: 'redis' as unknown as 'memory' })
    ).toThrow(/Unknown SESSION_STORE/);
  });
});

describe('real routes over real HTTP', () => {
  let close: () => Promise<void>;
  let client: HttpClient;

  let db: InstanceType<typeof MemoryDb>;

  beforeAll(async () => {
    db = new MemoryDb();
    __setPoolForTests(db.asPool());
    const harness = await listen(createApp({ sessionStore: 'memory' }));
    client = harness.client;
    close = harness.close;
  });

  afterAll(async () => {
    await close();
    __setPoolForTests(null);
  });

  it('public market gateway is mounted and forwards only to its fixed Binance endpoint', async () => {
    const realFetch = globalThis.fetch;
    const upstreamFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api.binance.com/')) return Response.json([]);
      return realFetch(input, init);
    });
    vi.stubGlobal('fetch', upstreamFetch);
    try {
      const res = await client.get('/api/market/binance/spot/api/v3/ticker/24hr?symbol=BTCUSDT');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
      expect(upstreamFetch).toHaveBeenCalledWith(
        'https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT',
        expect.objectContaining({ method: 'GET' }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GET /api/v1/meta exposes the primary V3.4 server state and canonical defaults', async () => {
    const res = await client.get('/api/v1/meta');
    expect(res.status).toBe(200);
    const body = res.body as {
      strategy: { id: string; timeframes: { exec: string; context: string[] } };
      universe: { symbols: string[]; pairs: Array<{ exchangeSymbol: string }> };
      engine: { enabled: boolean };
      marketData: { readOnly: boolean; orderPlacement: boolean };
      push: { enabled: boolean };
    };
    expect(body.strategy).toMatchObject({
      id: 'V3_4_HTF_ZONE_MITIGATION_QUALITY',
      timeframes: { exec: '1h', context: ['4h'] },
    });
    expect(body.universe.symbols).toEqual(['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT']);
    expect(body.universe.pairs.map((pair) => pair.exchangeSymbol)).toEqual(body.universe.symbols);
    expect(body.engine.enabled).toBe(false);
    expect(body.marketData).toMatchObject({ readOnly: true, orderPlacement: false });
    expect(body.push.enabled).toBe(false);
  });

  it('GET /api/v1/signals returns an honest empty primary-server list when no rows exist', async () => {
    const res = await client.get('/api/v1/signals');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      items: [],
      count: 0,
      total: 0,
      scannerEnabled: false,
      source: 'primary-server',
      stale: false,
    });
  });

  it('POST/PATCH/DELETE are not exposed under /api/v1 and do not touch the database', async () => {
    const before = db.executed.length;
    const responses = await Promise.all([
      client.post('/api/v1/signals', { strategyId: 'V3_4_HTF_ZONE_MITIGATION_QUALITY' }),
      client.patch('/api/v1/signals/00000000-0000-4000-8000-000000000001', { status: 'CLOSED' }),
      client.delete('/api/v1/signals/00000000-0000-4000-8000-000000000001'),
    ]);
    expect(responses.map((response) => response.status)).toEqual([404, 404, 404]);
    expect(db.executed.slice(before)).toEqual([]);
  });

  it('GET /api/v1/candles uses the fixed server gateway and rejects pairs outside the V3.4 universe', async () => {
    const intervalMs = 3_600_000;
    const openTime = Math.floor(Date.now() / intervalMs) * intervalMs;
    const closeTime = openTime + intervalMs - 1;
    const expectedUpstream = 'https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=20';
    const realFetch = globalThis.fetch;
    const upstreamCalls: string[] = [];
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith('https://api.binance.com/')) return realFetch(input, init);
      upstreamCalls.push(url);
      expect(url).toBe(expectedUpstream);
      return Response.json([[openTime, '100', '110', '95', '105', '123.4', closeTime]]);
    });
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const rejected = await client.get('/api/v1/candles?symbol=ADAUSDT&interval=1h&limit=20');
      expect(rejected.status).toBe(400);
      expect(upstreamCalls).toEqual([]);

      const res = await client.get('/api/v1/candles?symbol=BTCUSDT&interval=1h&limit=20');
      expect(res.status).toBe(200);
      expect(upstreamCalls).toEqual([expectedUpstream]);
      expect(res.body).toMatchObject({
        exchangeSymbol: 'BTCUSDT',
        interval: '1h',
        count: 1,
        candles: [{ open: 100, high: 110, low: 95, close: 105, volume: 123.4 }],
        source: { exchange: 'Binance' },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GET /api/health → 200 with app identity', async () => {
    const res = await client.get('/api/health');
    expect(res.status).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(body.app).toBe('CRYPTORA Market Intelligence Terminal');
    expect(body.version).toBeTruthy();
    expect(typeof body.uptimeSeconds).toBe('number');
    // Контракт расширен: `database` — объект отчёта, строковый статус
    // сохранён в back-compat поле `databaseStatus`.
    expect(['connected', 'disconnected']).toContain(body.databaseStatus);
    const database = body.database as Record<string, unknown>;
    expect(['ok', 'error']).toContain(database.status);
    expect(typeof database.latencyMs).toBe('number');
  });

  it('GET /api/health exposes ONLY booleans for mail/providers — no hosts, ids or secrets', async () => {
    const res = await client.get('/api/health');
    expect(res.status).toBe(200);
    const body = res.body as {
      mail: Record<string, unknown>;
      providers: Record<string, unknown>;
    };

    // mail: exactly { configured: boolean } — no kind/host/user/from.
    expect(Object.keys(body.mail).sort()).toEqual(['configured']);
    expect(typeof body.mail.configured).toBe('boolean');

    // providers: exactly the four enable flags, all booleans.
    expect(Object.keys(body.providers).sort()).toEqual(['google', 'telegram', 'vk', 'yandex']);
    for (const v of Object.values(body.providers)) expect(typeof v).toBe('boolean');

    // Nothing config-shaped leaks anywhere in the payload.
    const blob = JSON.stringify(res.body);
    for (const needle of [
      'smtp',
      'SMTP',
      'client_id',
      'clientId',
      'apps.googleusercontent.com',
      'secret',
      'SECRET',
      'token',
      'BOT',
      '@', // no email addresses / smtp users
    ]) {
      expect(blob, `health leaked "${needle}"`).not.toContain(needle);
    }
  });

  it('GET /api/me without auth → 401 JSON', async () => {
    const res = await client.get('/api/me');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: expect.any(String) });
  });

  it('GET /api/admin/dashboard without auth → 401 JSON', async () => {
    const res = await client.get('/api/admin/dashboard');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: expect.any(String) });
  });

  it('GET /api/admin/users without auth → 401 JSON', async () => {
    const res = await client.get('/api/admin/users');
    expect(res.status).toBe(401);
  });

  it('PATCH /api/me without auth → 401 JSON', async () => {
    const res = await client.patch('/api/me', { displayName: 'Hacker' });
    expect(res.status).toBe(401);
  });

  it('unknown /api route → 404 with JSON body', async () => {
    const res = await client.get('/api/definitely-not-a-route');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.body).toMatchObject({ error: 'Ресурс не найден' });
  });

  it('unknown route under a public prefix → 404 JSON', async () => {
    const res = await client.get('/api/auth/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: expect.any(String) });
  });

  it('unknown route under /api/admin → 401, not 404 (admin routes never leak existence)', async () => {
    // router.use(requireAuth, requireAdmin) runs before routing, so an
    // unauthenticated caller cannot distinguish "no such route" from
    // "you are not allowed". That is the intended behaviour.
    const res = await client.get('/api/admin/nope/deep');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: expect.any(String) });
  });

  it('sets security headers via helmet', async () => {
    const res = await client.get('/api/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
