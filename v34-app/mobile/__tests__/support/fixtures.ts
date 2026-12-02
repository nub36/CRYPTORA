/**
 * Фабрики тестовых данных. Значения нарочно «неудобные» (не круглые), чтобы
 * тесты ловили подстановку/округление на клиенте.
 */
import type { ApiClient, CandleParams, ListParams } from '../../src/api/client';
import { ApiError } from '../../src/api/client';
import type {
  Candle, CandlesResponse, MetaResponse, SignalProgress, SignalView, SignalsListResponse,
} from '../../src/api/types';

/** Переопределения сигнала: прогресс можно задать частично. */
export type SignalOverrides = Omit<Partial<SignalView>, 'progress'> & { progress?: Partial<SignalProgress> };

export function makeSignal(overrides: SignalOverrides = {}): SignalView {
  const base: SignalView = {
    id: 'V3_4_HTF_ZONE_MITIGATION_QUALITY-BTCUSDT-1760000000000',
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
    entry: { price: 61300.17, at: '2026-10-05T11:02:00.000Z' },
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
    status: 'FILLED',
    statusAt: '2026-10-05T11:02:00.000Z',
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
    events: [
      { type: 'NEW_SIGNAL', occurredAt: '2026-10-05T10:00:07.000Z' },
      { type: 'FILL', occurredAt: '2026-10-05T11:02:00.000Z' },
    ],
    provenanceStatus: 'VERIFIED',
    dataSource: { exchange: 'Binance', isFallback: false },
    stale: false,
    staleReason: null,
    asOf: '2026-10-05T12:00:00.000Z',
  };
  return {
    ...base,
    ...overrides,
    progress: { ...base.progress, ...(overrides.progress ?? {}) },
  };
}

/** Ряд свечей «лесенкой»: значения не круглые — подстановка была бы заметна. */
export function makeCandles(overrides: Partial<CandlesResponse> = {}): CandlesResponse {
  const start = 1_760_000_000;
  const candles: Candle[] = Array.from({ length: 30 }, (_, i) => {
    const open = 61_000 + i * 7.3;
    return {
      time: start + i * 3_600,
      open,
      high: open + 55.17,
      low: open - 41.09,
      close: open + (i % 2 === 0 ? 12.5 : -9.25),
      volume: 100 + i,
      closed: i < 29,
    };
  });
  return {
    symbol: 'BTC/USDT',
    exchangeSymbol: 'BTCUSDT',
    interval: '1h',
    limit: 120,
    count: candles.length,
    candles,
    source: { id: 'binance-spot-public-klines', exchange: 'Binance', isFallback: false },
    asOf: '2026-10-05T12:00:00.000Z',
    stale: false,
    staleReason: null,
    ...overrides,
  };
}

export function makeList(items: SignalView[], overrides: Partial<SignalsListResponse> = {}): SignalsListResponse {
  return {
    items,
    count: items.length,
    total: items.length,
    limit: 50,
    nextCursor: null,
    asOf: '2026-10-05T12:00:00.000Z',
    stale: false,
    staleReason: null,
    scannerEnabled: true,
    producerEnabled: true,
    enabledStrategyIds: ['V3_4_HTF_ZONE_MITIGATION_QUALITY'],
    source: 'primary-server',
    ...overrides,
  };
}

export function makeMeta(overrides: Partial<MetaResponse> = {}): MetaResponse {
  return {
    apiVersion: 'v1',
    serverVersion: '0.1.0',
    minAppVersion: '0.1.0',
    serverTime: '2026-10-05T12:00:00.000Z',
    strategy: {
      id: 'V3_4_HTF_ZONE_MITIGATION_QUALITY',
      version: '3.4',
      name: 'HTF zone mitigation + quality gates',
      nameRu: 'Митигация старшей зоны с гейтами качества',
      badge: 'DERIVED_NO_BACKTEST',
      badgeLabel: 'исследование без бэктеста',
      timeframes: { exec: '1h', context: ['4h'] },
    },
    universe: {
      symbols: ['BTCUSDT'],
      defaultSymbols: ['BTCUSDT'],
      quote: 'USDT',
      pairs: [{ symbol: 'BTC/USDT', exchangeSymbol: 'BTCUSDT' }],
    },
    marketData: {
      id: 'binance-spot-public-klines',
      exchange: 'Binance',
      venue: 'spot',
      baseUrl: 'https://api.binance.com',
      readOnly: true,
      apiKeysRequired: false,
      orderPlacement: false,
      feeVenueAssumed: 'BINANCE_USDT_FUTURES',
      requestTimeoutMs: 10000,
    },
    engine: {
      enabled: true,
      status: 'ON',
      scanIntervalSeconds: 60,
      scanIntervalMs: 60000,
      scanStaleAfterMs: 180000,
      lastScanAt: '2026-10-05T11:59:00.000Z',
      lastSignalAt: null,
      lastSuccessfulScanAt: '2026-10-05T11:59:00.000Z',
      hasError: false,
      dataStatus: 'fresh',
      staleReason: null,
    },
    push: { enabled: false, configured: false, missing: ['FCM API не подключён к основному backend'], reason: 'push отключён' },
    statuses: { all: ['ACTIVE', 'FILLED'], open: ['ACTIVE', 'FILLED'], closed: ['CLOSED'] },
    disclaimer: 'Аналитические сигналы, не инвестиционная рекомендация.',
    ...overrides,
  };
}

export interface FakeApiOptions {
  signals?: SignalView[] | SignalsListResponse | (() => Promise<SignalsListResponse>);
  detail?: SignalView | (() => Promise<SignalView>);
  meta?: MetaResponse | (() => Promise<MetaResponse>);
  candles?: CandlesResponse | (() => Promise<CandlesResponse>);
}

/** Клиент с записываемыми вызовами — чтобы проверять, что UI просит именно то, что нужно. */
export function makeFakeApi(options: FakeApiOptions = {}) {
  const calls = { list: [] as ListParams[], detail: [] as string[], meta: 0, candles: [] as CandleParams[] };
  const api: ApiClient = {
    baseUrl: 'https://signals.test.local',
    async getSignals(params: ListParams = {}) {
      calls.list.push(params);
      const s = options.signals;
      if (typeof s === 'function') return s();
      if (Array.isArray(s)) return makeList(s);
      return s ?? makeList([]);
    },
    async getSignal(id: string) {
      calls.detail.push(id);
      const d = options.detail;
      if (typeof d === 'function') return d();
      if (d) return d;
      throw new ApiError('http', 'сигнал не найден', 404);
    },
    async getMeta() {
      calls.meta += 1;
      const m = options.meta;
      if (typeof m === 'function') return m();
      return m ?? makeMeta();
    },
    async getCandles(params: CandleParams) {
      calls.candles.push(params);
      const c = options.candles;
      if (typeof c === 'function') return c();
      return c ?? makeCandles({ exchangeSymbol: params.symbol });
    },
  };
  return { api, calls };
}

/** Управляемая ошибка сети для проверки состояний. */
export function failingApi(kind: 'network' | 'timeout' | 'http' = 'network') {
  const message = kind === 'timeout' ? 'сервер не ответил вовремя' : kind === 'http' ? 'сервер вернул HTTP 503' : 'нет связи с сервером сигналов';
  const api: ApiClient = {
    baseUrl: 'https://signals.test.local',
    async getSignals() { throw new ApiError(kind, message, kind === 'http' ? 503 : null); },
    async getSignal() { throw new ApiError(kind, message, kind === 'http' ? 503 : null); },
    async getMeta() { throw new ApiError(kind, message, kind === 'http' ? 503 : null); },
    async getCandles() { throw new ApiError(kind, message, kind === 'http' ? 503 : null); },
  };
  return { api, message };
}
