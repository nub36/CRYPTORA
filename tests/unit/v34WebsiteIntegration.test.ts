// @vitest-environment node
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
// @ts-expect-error Server JavaScript module has no TypeScript declarations.
import signals from '../../server/routes/signals.js';
import mobile from '../../server/routes/v34Mobile.js';

const id = 'V3_4_HTF_ZONE_MITIGATION_QUALITY-BTCUSDT-1795942800000';
const signal = {
  id, strategy: { id: 'V3_4_HTF_ZONE_MITIGATION_QUALITY', version: '3.4', name: 'V3.4' },
  symbol: 'BTC/USDT', exchangeSymbol: 'BTCUSDT', direction: 'LONG', timeframe: '1h',
  setupAt: '2026-11-29T09:00:00.000Z', publishedAt: '2026-11-29T10:00:00.000Z',
  statusAt: '2026-11-29T11:00:00.000Z', entryZone: { low: 61300.17, high: 61988.43 },
  entry: null, initialStopLoss: 60901.53, targets: [{ level: 1, price: 62450.21 }, { level: 2, price: 63980.09 }],
  status: 'INVALIDATED', closedAt: '2026-11-29T11:00:00.000Z', outcome: null,
  progress: { tp1Hit: false, tp2Hit: false, stopHit: false, currentStop: null },
  events: [], provenanceStatus: 'VERIFIED', stale: false, asOf: '2026-11-29T12:00:00.000Z',
};
let upstream: Server; let website: Server; let url: string; let upstreamUrl: string; let calls: string[] = [];
async function listen(app: express.Express) {
  const server = await new Promise<Server>((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  return [server, `http://127.0.0.1:${(server.address() as { port: number }).port}`] as const;
}
async function get(path: string) { const r = await fetch(url + path); return { status: r.status, body: await r.json() }; }
beforeAll(async () => {
  const source = express();
  source.get('/api/v1/signals', (req, res) => {
    calls.push(req.originalUrl);
    const offset = req.query.cursor ? Number(req.query.cursor) : 0;
    const limit = Number(req.query.limit);
    const all = Array.from({ length: 205 }, (_, n) => ({ ...signal, id: n === 0 ? id : `signal-${n}` }));
    res.json({ items: all.slice(offset, offset + limit), total: all.length, nextCursor: offset + limit < all.length ? String(offset + limit) : null, asOf: signal.asOf, stale: false });
  });
  source.get('/api/v1/signals/:id', (req, res) => res.json({ signal: { ...signal, id: req.params.id }, asOf: signal.asOf }));
  [upstream, upstreamUrl] = await listen(source);
  process.env.V34_UPSTREAM_URL = upstreamUrl;
  const app = express(); app.use('/api/signals', signals); app.use('/api/v1', mobile);
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(500).json({ error: err.message }));
  [website, url] = await listen(app);
});
afterAll(async () => { delete process.env.V34_UPSTREAM_URL; await new Promise<void>((r) => website.close(() => r())); if (upstream.listening) await new Promise<void>((r) => upstream.close(() => r())); });

describe('V3.4 HTTP boundary', () => {
  it('maps list and detail identically, including upstream progress and provenance', async () => {
    const list = await get('/api/signals?limit=1');
    const detail = await get(`/api/signals/${id}`);
    expect(list.status).toBe(200); expect(detail.status).toBe(200);
    expect(detail.body.signal).toEqual(list.body.signals[0]);
    expect(detail.body.signal).toMatchObject({ id, status: 'INVALIDATED', direction: 'LONG', strategyId: signal.strategy.id, timeframe: '1h', entryMin: 61300.17, entryMax: 61988.43, stopLoss: 60901.53, targets: [62450.21, 63980.09], provenanceStatus: 'VERIFIED', progress: signal.progress });
    const appList = await get('/api/v1/signals?limit=1');
    const appDetail = await get(`/api/v1/signals/${id}`);
    expect(appList.body.items[0]).toEqual(appDetail.body.signal);
  });
  it('translates offset and cursor across capped upstream pages with true total', async () => {
    calls = [];
    const list = await get('/api/signals?offset=100&limit=100&direction=LONG&open=true');
    expect(list.body.total).toBe(205); expect(list.body.signals).toHaveLength(100);
    expect(list.body.signals[0].id).toBe('signal-100');
    expect(calls).toHaveLength(2); expect(calls[0]).toContain('status=ACTIVE%2CFILLED'); expect(calls[0]).toContain('direction=LONG');
    const appList = await get('/api/v1/signals?cursor=100&limit=100');
    expect(appList.body.items[0].id).toBe('signal-100'); expect(appList.body.nextCursor).toBe('200');
  });
  it('refuses PostgreSQL statistics under upstream for any period', async () => {
    const result = await get('/api/signals/statistics?period=7d');
    expect(result.status).toBe(503); expect(result.body.error).toBe('V34_STATISTICS_UNAVAILABLE'); expect(result.body.totals).toBeUndefined();
  });
  it('fails explicitly when upstream is unavailable, never falls back to PostgreSQL', async () => {
    await new Promise<void>((r) => upstream.close(() => r()));
    for (const path of ['/api/signals', `/api/signals/${id}`, '/api/v1/signals', `/api/v1/signals/${id}`]) {
      const result = await get(path);
      expect(result.status).toBe(503); expect(result.body.error).toBe('V34_UPSTREAM_UNAVAILABLE');
    }
  });
});
