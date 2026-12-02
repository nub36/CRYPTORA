// @vitest-environment node
import { describe, expect, it } from 'vitest';
import mobileRouter, {
  __internals,
  V34_MOBILE_STRATEGY_ID,
} from '../../server/routes/v34Mobile.js';

const DEFAULT_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT'];

function strategyState(overrides: Record<string, unknown> = {}) {
  return {
    strategyId: V34_MOBILE_STRATEGY_ID,
    enabled: false,
    status: 'OFF',
    scanIntervalSeconds: 60,
    symbols: null,
    lastScanAt: null,
    lastSignalAt: null,
    lastError: null,
    ...overrides,
  };
}

describe('read-only V3.4 mobile API adapter', () => {
  it('публикует пары и таймфреймы каталога, но не включает scanner или push', () => {
    const meta = __internals.getMetaPayload(strategyState(), Date.parse('2026-11-29T12:00:00.000Z'));

    expect(meta.apiVersion).toBe('primary-v34-readonly/2');
    expect(meta.strategy.id).toBe(V34_MOBILE_STRATEGY_ID);
    expect(meta.strategy.timeframes).toEqual({ exec: '1h', context: ['4h'] });
    expect(meta.universe.symbols).toEqual(DEFAULT_SYMBOLS);
    expect(meta.universe.pairs.map((pair) => pair.exchangeSymbol)).toEqual(DEFAULT_SYMBOLS);
    expect(meta.engine.enabled).toBe(false);
    expect(meta.engine.dataStatus).toBe('unknown');
    expect(meta.push).toMatchObject({ enabled: false, configured: false });
    expect(meta.marketData).toMatchObject({ readOnly: true, apiKeysRequired: false, orderPlacement: false });
  });

  it('уважает явный серверный список и не добавляет пары от клиента', () => {
    const allowed = __internals.getAllowedSymbols(strategyState({ symbols: ['ethusdt', 'ETHUSDT', 'BAD', 'BTC/USDT'] }));
    expect(allowed).toEqual(['ETHUSDT']);
  });

  it('помечает выключенный, неизвестный и устаревший scanner без выдумывания успешного скана', () => {
    const disabled = __internals.getScannerSnapshot(strategyState(), Date.parse('2026-11-29T12:00:00.000Z'));
    expect(disabled).toMatchObject({ enabled: false, lastScanAt: null, lastSuccessfulScanAt: null, dataStatus: 'unknown' });

    const unknown = __internals.getScannerSnapshot(strategyState({ enabled: true, status: 'ON' }), Date.parse('2026-11-29T12:00:00.000Z'));
    expect(unknown).toMatchObject({ enabled: true, dataStatus: 'unknown', lastSuccessfulScanAt: null });

    const stale = __internals.getScannerSnapshot(strategyState({
      enabled: true,
      status: 'ON',
      lastScanAt: '2026-11-29T11:56:59.999Z',
    }), Date.parse('2026-11-29T12:00:00.000Z'));
    expect(stale.dataStatus).toBe('stale');
    expect(stale.lastSuccessfulScanAt).toBe('2026-11-29T11:56:59.999Z');
  });

  it('фильтрует сигналы по канонической паре и валидирует фильтры', () => {
    const parsed = __internals.parseSignalQuery({
      symbol: 'BTCUSDT',
      status: 'ACTIVE',
      direction: 'long',
      limit: '25',
      cursor: '50',
    });

    expect(parsed).toMatchObject({
      ok: true,
      filters: {
        status: 'ACTIVE',
        symbol: 'BTC/USDT',
        direction: 'LONG',
      },
      limit: 25,
      offset: 50,
    });
    // The mobile route is a projection of the entire public server feed; a
    // non-V3.4 pair is valid unless the root signal API itself rejects it.
    expect(__internals.parseSignalQuery({ symbol: 'ADAUSDT' }).filters.symbol).toBe('ADA/USDT');
    expect(__internals.parseSignalQuery({ symbol: 'ADA' }).filters.symbol).toBe('ADA/USDT');
    expect(__internals.parseSignalQuery({ symbol: 'ETH/BTC' }).filters.symbol).toBe('ETH/BTC');
    expect(__internals.parseSignalQuery({ status: 'PROFIT' }).ok).toBe(false);
    expect(__internals.parseSignalQuery({ status: 'ACTIVE,FILLED' }).ok).toBe(false);
    expect(__internals.parseSignalQuery({ strategy: V34_MOBILE_STRATEGY_ID }).filters.strategyId)
      .toBe(V34_MOBILE_STRATEGY_ID);
    expect(__internals.parseSignalQuery({ open: 'false' }).filters.statuses)
      .toEqual(['TARGET_REACHED', 'INVALIDATED', 'CLOSED', 'EXPIRED', 'CANCELLED', 'UNRESOLVED']);
    expect(__internals.parseSignalQuery({ status: 'ACTIVE', open: 'false' }).filters)
      .toMatchObject({ status: 'ACTIVE', statuses: ['TARGET_REACHED', 'INVALIDATED', 'CLOSED', 'EXPIRED', 'CANCELLED', 'UNRESOLVED'] });
  });

  it('проецирует только сохранённые уровни, времена и lifecycle; отсутствующее остаётся null', () => {
    const record = {
      id: '00000000-0000-4000-8000-000000000001',
      strategyId: V34_MOBILE_STRATEGY_ID,
      strategyVersion: '3.4',
      symbol: 'BTC/USDT',
      timeframe: '1h',
      direction: 'LONG',
      signalCandleTs: new Date('2026-11-29T09:00:00.000Z'),
      createdAt: new Date('2026-11-29T10:00:00.000Z'),
      updatedAt: new Date('2026-11-29T10:00:00.000Z'),
      entryMin: 61300.17,
      entryMax: 61988.43,
      fillPrice: null,
      filledAt: null,
      fillStop: null,
      fillTargets: null,
      stopLoss: 60901.53,
      targets: [62450.21, 63980.09],
      tp1: 62450.21,
      tp2: 63980.09,
      status: 'ACTIVE',
      closedAt: null,
      closeReason: null,
      closePrice: null,
      resultR: null,
      netResultR: null,
      pnlResultPct: null,
      barsHeld: null,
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
      lifecycleEvents: [
        { eventType: 'NEW_SIGNAL', occurredAt: new Date('2026-11-29T10:00:00.000Z') },
      ],
      // Persisted integrity/provenance/test-run fields are not part of the public mobile DTO.
      hash: 'sha256-private-ledger-hash',
      previousHash: 'private-previous-hash',
      outcomeHash: 'private-outcome-hash',
      metadata: { internalNote: 'must not be exposed' },
      provenanceStatus: 'UNKNOWN',
      testRunId: 'private-test-run-id',
      userId: 'private-user-id',
    };

    const view = __internals.toMobileSignal(record, __internals.getScannerSnapshot(strategyState()), Date.parse('2026-11-29T12:00:00.000Z'));
    expect(view).toMatchObject({
      id: record.id,
      symbol: 'BTC/USDT',
      exchangeSymbol: 'BTCUSDT',
      setupAt: '2026-11-29T09:00:00.000Z',
      publishedAt: '2026-11-29T10:00:00.000Z',
      entryZone: { low: 61300.17, high: 61988.43 },
      entry: null,
      initialStopLoss: 60901.53,
      targets: [{ level: 1, price: 62450.21 }, { level: 2, price: 63980.09 }],
      outcome: null,
      events: [{ type: 'NEW_SIGNAL', occurredAt: '2026-11-29T10:00:00.000Z' }],
      provenanceStatus: 'UNKNOWN',
      stale: false,
      asOf: '2026-11-29T12:00:00.000Z',
    });
    expect(view.provenanceStatus).toBe('UNKNOWN');
    expect(view.strategy).toEqual({ id: V34_MOBILE_STRATEGY_ID, version: '3.4', name: 'HTF Zone Mitigation + Target Quality' });
    expect(view.execution).toBeNull();
    for (const privateField of ['hash', 'previousHash', 'outcomeHash', 'metadata', 'testRunId', 'userId']) {
      expect(view).not.toHaveProperty(privateField);
    }
  });

  it('сохраняет id, статус, стратегию и явное отсутствие целей у любого серверного сигнала', () => {
    const serverRow = {
      id: '00000000-0000-4000-8000-000000000042',
      strategyId: 'V3_0_HTF_LIQUIDATION_TRAP',
      strategyVersion: '3.0',
      symbol: 'ADA/BTC',
      timeframe: '1h',
      direction: 'SHORT',
      signalCandleTs: new Date('2026-11-29T09:00:00.000Z'),
      createdAt: new Date('2026-11-29T10:00:00.000Z'),
      updatedAt: new Date('2026-11-29T11:00:00.000Z'),
      entryMin: 1.2,
      entryMax: 1.3,
      fillPrice: 1.25,
      filledAt: new Date('2026-11-29T10:30:00.000Z'),
      fillStop: 1.4,
      fillTargets: [],
      stopLoss: 1.5,
      targets: [],
      // Even when legacy columns remain populated, [] is the canonical no-targets value.
      tp1: 1.1,
      tp2: 1.0,
      status: 'TARGET_REACHED',
      closedAt: new Date('2026-11-29T11:00:00.000Z'),
      closeReason: 'TP2',
      closePrice: 1.0,
      resultR: 1.5,
      netResultR: 1.4,
      pnlResultPct: 5,
      barsHeld: 4,
      progress: {},
      lifecycleEvents: [],
      provenanceStatus: 'VERIFIED',
    };
    const view = __internals.toMobileSignal(
      serverRow,
      __internals.getScannerSnapshot(strategyState()),
      Date.parse('2026-11-29T12:00:00.000Z'),
    );

    expect(view).toMatchObject({
      id: serverRow.id,
      symbol: 'ADA/BTC',
      exchangeSymbol: 'ADABTC',
      status: serverRow.status,
      strategy: {
        id: serverRow.strategyId,
        version: '3.0',
        name: 'HTF Liquidation Trap',
      },
      targets: [],
      execution: { stopLoss: 1.4, targets: [] },
      provenanceStatus: 'VERIFIED',
    });
  });

  it('не имеет write-маршрутов', () => {
    const routerStack = (mobileRouter as unknown as {
      stack: Array<{ route?: { methods: Record<string, boolean> } }>;
    }).stack;
    const routeLayers = routerStack.flatMap((layer) => layer.route ? [layer.route] : []);
    expect(routeLayers.length).toBeGreaterThan(0);
    for (const route of routeLayers) {
      expect(route.methods).toEqual({ get: true });
    }
  });
});
