import http from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error JS route module without .d.ts
import signalsRouter from '../../server/routes/signals.js';
import v34MobileRouter from '../../server/routes/v34Mobile.js';

const UPSTREAM_SIGNAL = {
  id: '00000000-0000-4000-8000-000000000001',
  strategy: {
    id: 'V3_4_HTF_ZONE_MITIGATION_QUALITY',
    version: '3.4',
    name: 'HTF zone mitigation + quality gates',
  },
  symbol: 'BTC/USDT',
  exchangeSymbol: 'BTCUSDT',
  direction: 'LONG',
  timeframe: '1h',
  setupAt: '2026-10-05T09:00:00.000Z',
  publishedAt: '2026-10-05T10:00:07.000Z',
  entryZone: { low: 61300.17, high: 61988.43 },
  entry: null,
  execution: {
    stopLoss: 60901.53,
    targets: [
      { level: 1, price: 62450.21 },
      { level: 2, price: 63980.09 },
    ],
  },
  initialStopLoss: 60901.53,
  targets: [
    { level: 1, price: 62450.21 },
    { level: 2, price: 63980.09 },
  ],
  status: 'ACTIVE',
  statusAt: '2026-10-05T10:00:07.000Z',
  closedAt: null,
  outcome: null,
  progress: {
    tp1Hit: false,
    tp1HitAt: null,
    tp2Hit: false,
    tp2HitAt: null,
    breakevenArmed: false,
    breakevenArmedAt: null,
    breakevenOccurred: false,
    breakevenOccurredAt: null,
    stopHit: false,
    stopHitAt: null,
    currentStop: null,
    currentStopBasis: null,
  },
  events: [{ type: 'NEW_SIGNAL', occurredAt: '2026-10-05T10:00:07.000Z' }],
  provenanceStatus: 'VERIFIED',
  dataSource: { exchange: 'Binance', isFallback: false },
  stale: false,
  staleReason: null,
  asOf: '2026-10-05T12:00:00.000Z',
};

describe('V3.4 loopback upstream provider (GET /api/signals + GET /api/v1/signals)', () => {
  let upstreamServer: http.Server;
  let backendServer: http.Server;
  let backendUrl: string;
  let prevUpstreamEnv: string | undefined;

  beforeAll(async () => {
    prevUpstreamEnv = process.env.V34_UPSTREAM_URL;
    upstreamServer = http.createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      if (req.url?.startsWith('/api/v1/signals/') && req.url.includes(UPSTREAM_SIGNAL.id)) {
        res.end(JSON.stringify({ signal: UPSTREAM_SIGNAL }));
        return;
      }
      if (req.url?.startsWith('/api/v1/signals')) {
        res.end(JSON.stringify({
          items: [UPSTREAM_SIGNAL],
          count: 1,
          total: 1,
          nextCursor: null,
          asOf: '2026-10-05T12:00:00.000Z',
          stale: false,
          staleReason: null,
        }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'Not found' }));
    });
    await new Promise<void>((resolve) => upstreamServer.listen(0, '127.0.0.1', resolve));
    const upAddr = upstreamServer.address();
    if (!upAddr || typeof upAddr === 'string') throw new Error('Failed to bind upstream test server');
    process.env.V34_UPSTREAM_URL = `http://127.0.0.1:${upAddr.port}`;

    const app = express();
    app.use('/api/signals', signalsRouter);
    app.use('/api/v1', v34MobileRouter);
    backendServer = http.createServer(app);
    await new Promise<void>((resolve) => backendServer.listen(0, '127.0.0.1', resolve));
    const beAddr = backendServer.address();
    if (!beAddr || typeof beAddr === 'string') throw new Error('Failed to bind backend test server');
    backendUrl = `http://127.0.0.1:${beAddr.port}`;
  });

  afterAll(async () => {
    if (prevUpstreamEnv === undefined) delete process.env.V34_UPSTREAM_URL;
    else process.env.V34_UPSTREAM_URL = prevUpstreamEnv;
    await new Promise<void>((resolve) => backendServer.close(() => resolve()));
    await new Promise<void>((resolve) => upstreamServer.close(() => resolve()));
  });

  it('отдаёт одинаковые ID, статус и уровни на сайте и в мобильном API', async () => {
    const [siteRes, mobileRes, detailRes] = await Promise.all([
      fetch(`${backendUrl}/api/signals?open=true&limit=50`),
      fetch(`${backendUrl}/api/v1/signals?open=true&limit=50`),
      fetch(`${backendUrl}/api/v1/signals/${UPSTREAM_SIGNAL.id}`),
    ]);

    expect(siteRes.status).toBe(200);
    expect(mobileRes.status).toBe(200);
    expect(detailRes.status).toBe(200);

    const [siteBody, mobileBody, detailBody] = await Promise.all([
      siteRes.json() as Promise<any>,
      mobileRes.json() as Promise<any>,
      detailRes.json() as Promise<any>,
    ]);

    expect(siteBody.source).toBe('v34-upstream');
    expect(siteBody.signals).toHaveLength(1);
    expect(mobileBody.items).toHaveLength(1);

    expect(siteBody.signals[0].id).toBe(UPSTREAM_SIGNAL.id);
    expect(siteBody.signals[0].status).toBe(UPSTREAM_SIGNAL.status);
    expect(mobileBody.items[0].id).toBe(UPSTREAM_SIGNAL.id);
    expect(mobileBody.items[0].status).toBe(UPSTREAM_SIGNAL.status);
    expect(detailBody.signal.id).toBe(UPSTREAM_SIGNAL.id);
    expect(detailBody.signal.status).toBe(UPSTREAM_SIGNAL.status);
  });

  it('возвращает явную ошибку 503 при недоступности V3.4 upstream, а не пустой список', async () => {
    await new Promise<void>((resolve) => upstreamServer.close(() => resolve()));
    const [siteRes, mobileRes] = await Promise.all([
      fetch(`${backendUrl}/api/signals?open=true&limit=50`),
      fetch(`${backendUrl}/api/v1/signals?open=true&limit=50`),
    ]);

    expect(siteRes.status).toBe(503);
    expect((await siteRes.json() as any).error).toBe('V34_UPSTREAM_UNAVAILABLE');
    expect(mobileRes.status).toBe(503);
    expect((await mobileRes.json() as any).error).toBe('V34_UPSTREAM_UNAVAILABLE');
  });
});
