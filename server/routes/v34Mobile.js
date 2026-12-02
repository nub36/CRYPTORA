/**
 * CRYPTORA V3.4 — read-only mobile API adapter over the PRIMARY backend.
 *
 * This router does not own a scanner, database, signal lifecycle, or strategy
 * implementation. It projects the main PostgreSQL strategy/signal records and
 * the existing allowlisted Binance Spot gateway into the mobile app's DTO.
 * Every endpoint here is GET-only; the standalone v34-app scanner is not used
 * in production.
 */
import { Router } from 'express';
import {
  fetchV34SignalDetail,
  fetchV34SignalsList,
  getV34UpstreamUrl,
  V34UpstreamError,
} from '../services/v34UpstreamProvider.js';
import { getStrategy, isKnownStrategyId } from '../services/strategyCatalog.js';
import { getStrategyState, listStrategyStates } from '../services/strategySettings.js';
import {
  listSignals,
  countSignals,
  getSignalWithProgressById,
  isSignalIdShape,
  SIGNAL_STATUSES,
  OPEN_SIGNAL_STATUSES,
  CLOSED_SIGNAL_STATUSES,
  MAX_SIGNALS_LIMIT,
  MAX_SIGNALS_OFFSET,
} from '../services/signalRepository.js';
import { requestMarketData } from '../services/marketDataGateway.js';
import { readPackageVersion } from '../services/health/version.js';
import { marketDataLimiter } from './marketData.js';

const router = Router();

export const V34_MOBILE_STRATEGY_ID = 'V3_4_HTF_ZONE_MITIGATION_QUALITY';
export const V34_MOBILE_INTERVALS = Object.freeze({ '1h': 3_600_000, '4h': 14_400_000 });
const V34_META = getStrategy(V34_MOBILE_STRATEGY_ID);
const BINANCE_KLINES_PATH = '/binance/spot/api/v3/klines';
const FALLBACK_DISCLAIMER =
  'Сигналы CRYPTORA — аналитические наблюдения, а не инвестиционная рекомендация. ' +
  'Сайт и приложение не исполняют сделки и не подключаются к торговым счетам.';

function isoOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function safeSymbols(state) {
  const configured = Array.isArray(state?.symbols) && state.symbols.length > 0
    ? state.symbols
    : (V34_META?.defaultSymbols ?? []);
  return [...new Set(configured
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim().toUpperCase())
    .filter((item) => /^[A-Z0-9]{1,20}USDT$/.test(item)))];
}

function pairName(exchangeSymbol) {
  return `${exchangeSymbol.slice(0, -4)}/USDT`;
}

function normalizePairSymbol(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toUpperCase();
  if (value.length === 0 || value.length > 32 || !/^[A-Z0-9/]+$/.test(value)) return null;
  if (value.includes('/')) {
    return /^[A-Z0-9]{2,20}\/[A-Z0-9]{2,10}$/.test(value) ? value : null;
  }
  // Match the public /api/signals normalization: a base symbol maps to USDT,
  // while an already concatenated USDT exchange symbol is split as a pair.
  if (value.endsWith('USDT') && value.length > 4) return `${value.slice(0, -4)}/USDT`;
  return /^[A-Z0-9]{2,20}$/.test(value) ? `${value}/USDT` : null;
}

function parseBoundedInteger(raw, { min, max, fallback }) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: fallback };
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return { ok: false };
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= max
    ? { ok: true, value }
    : { ok: false };
}

function getScannerSnapshot(state, nowMs = Date.now()) {
  const enabled = state?.enabled === true;
  const scanIntervalSeconds = Number.isSafeInteger(state?.scanIntervalSeconds) && state.scanIntervalSeconds >= 15
    ? state.scanIntervalSeconds
    : (V34_META?.defaultScanIntervalSeconds ?? 60);
  const lastScanAt = isoOrNull(state?.lastScanAt);
  const hasError = Boolean(state?.lastError);
  const ageMs = lastScanAt === null ? null : Math.max(0, nowMs - Date.parse(lastScanAt));

  let dataStatus = 'unknown';
  let staleReason = null;
  if (!enabled) {
    staleReason = 'Серверный сканер V3.4 выключен; новые сигналы не создаются.';
  } else if (hasError) {
    dataStatus = 'error';
    staleReason = 'Последний цикл серверного сканера завершился ошибкой.';
  } else if (lastScanAt !== null && ageMs !== null) {
    if (ageMs > scanIntervalSeconds * 3_000) {
      dataStatus = 'stale';
      staleReason = 'Последний успешный цикл сканера старше трёх интервалов.';
    } else {
      dataStatus = 'fresh';
    }
  }

  return {
    enabled,
    status: typeof state?.status === 'string' ? state.status : (enabled ? 'ON' : 'OFF'),
    scanIntervalSeconds,
    lastScanAt,
    lastSignalAt: isoOrNull(state?.lastSignalAt),
    lastSuccessfulScanAt: enabled && !hasError ? lastScanAt : null,
    hasError,
    dataStatus,
    staleReason,
  };
}

function getAllowedSymbols(state) {
  return safeSymbols(state);
}

function getMetaPayload(state, nowMs = Date.now()) {
  if (!V34_META) throw new Error('V3.4 is missing from the primary strategy catalog');
  const symbols = getAllowedSymbols(state);
  const scanner = getScannerSnapshot(state, nowMs);
  return {
    apiVersion: 'primary-v34-readonly/2',
    serverVersion: readPackageVersion(),
    minAppVersion: '0.2.0',
    serverTime: new Date(nowMs).toISOString(),
    strategy: {
      id: V34_META.id,
      version: V34_META.version,
      name: V34_META.name,
      nameRu: V34_META.nameRu,
      badge: V34_META.badge,
      badgeLabel: V34_META.badge === 'DERIVED_NO_BACKTEST' ? 'Derived · no backtest' : V34_META.badge,
      timeframes: {
        exec: V34_META.execTimeframe,
        context: [...V34_META.contextTimeframes],
      },
    },
    universe: {
      symbols,
      defaultSymbols: [...V34_META.defaultSymbols],
      quote: 'USDT',
      pairs: symbols.map((exchangeSymbol) => ({
        symbol: pairName(exchangeSymbol),
        exchangeSymbol,
      })),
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
      requestTimeoutMs: 8_000,
    },
    engine: {
      ...scanner,
      scanIntervalMs: scanner.scanIntervalSeconds * 1_000,
      scanStaleAfterMs: scanner.scanIntervalSeconds * 3_000,
    },
    // The primary CRYPTORA backend has no FCM device-registration endpoint.
    // Push remains disabled instead of prompting for permissions or posting a token.
    push: {
      enabled: false,
      configured: false,
      missing: ['FCM is not enabled on the primary CRYPTORA backend'],
      reason: 'Push-уведомления отключены: основной backend CRYPTORA их не обслуживает.',
    },
    statuses: {
      all: [...SIGNAL_STATUSES],
      open: [...OPEN_SIGNAL_STATUSES],
      closed: [...CLOSED_SIGNAL_STATUSES],
    },
    disclaimer: FALLBACK_DISCLAIMER,
  };
}

function toMobileSignal(signal, scanner, nowMs = Date.now()) {
  const rawEvents = Array.isArray(signal.lifecycleEvents) ? signal.lifecycleEvents : [];
  const events = rawEvents
    .filter((event) => event && typeof event.eventType === 'string')
    .filter((event) => ['NEW_SIGNAL', 'FILL', 'TP1', 'TP2', 'BREAKEVEN', 'STOP_LOSS', 'CLOSED', 'CANCELLED'].includes(event.eventType))
    .map((event) => ({ type: event.eventType, occurredAt: isoOrNull(event.occurredAt) }));
  const progress = signal.progress && typeof signal.progress === 'object' ? signal.progress : {};
  const closeReason = typeof signal.closeReason === 'string' ? signal.closeReason : null;
  const beEvent = rawEvents.find((event) => event?.eventType === 'BREAKEVEN');
  const beProvenByOutcome = closeReason === 'TP1_THEN_BE' || closeReason === 'BE';
  const isStale = scanner.enabled && (scanner.dataStatus === 'stale' || scanner.dataStatus === 'error');
  const fillAt = isoOrNull(signal.filledAt);
  const fillPrice = typeof signal.fillPrice === 'number' && Number.isFinite(signal.fillPrice)
    ? signal.fillPrice
    : null;
  // Как и сайт, пустой массив `targets` — явное «целей нет»; legacy tp1/tp2
  // используются только для старых строк, где массива вообще нет (null).
  const targetPrices = Array.isArray(signal.targets)
    ? signal.targets.filter((price) => typeof price === 'number' && Number.isFinite(price))
    : [signal.tp1, signal.tp2].filter((price) => typeof price === 'number' && Number.isFinite(price));
  const closedAt = isoOrNull(signal.closedAt);
  const outcomeExists = closedAt !== null || closeReason !== null
    || signal.resultR !== null && signal.resultR !== undefined
    || signal.netResultR !== null && signal.netResultR !== undefined;
  const entryMin = typeof signal.entryMin === 'number' && Number.isFinite(signal.entryMin) ? signal.entryMin : null;
  const entryMax = typeof signal.entryMax === 'number' && Number.isFinite(signal.entryMax) ? signal.entryMax : null;
  const symbol = normalizePairSymbol(signal.symbol);
  const exchangeSymbol = symbol ? symbol.replace('/', '') : '';
  const strategyMeta = getStrategy(signal.strategyId);
  const strategyVersion = typeof signal.strategyVersion === 'string' && signal.strategyVersion
    ? signal.strategyVersion
    : strategyMeta?.version ?? null;
  const setupAt = isoOrNull(signal.signalCandleTs);
  const publishedAt = isoOrNull(signal.createdAt);
  if (!setupAt || !publishedAt || !symbol) {
    throw new Error('Persisted server signal is missing its symbol or timestamps');
  }

  const fillStopLoss = typeof signal.fillStop === 'number' && Number.isFinite(signal.fillStop)
    ? signal.fillStop
    : null;
  const fillTargetPrices = Array.isArray(signal.fillTargets)
    ? signal.fillTargets.filter((price) => typeof price === 'number' && Number.isFinite(price))
    : null;
  const hasExecutionLevels = fillAt !== null || fillPrice !== null || fillStopLoss !== null || fillTargetPrices !== null;
  const provenanceStatus = ['VERIFIED', 'MISMATCH', 'UNKNOWN'].includes(signal.provenanceStatus)
    ? signal.provenanceStatus
    : 'UNKNOWN';

  return {
    id: String(signal.id),
    strategy: {
      id: String(signal.strategyId),
      version: strategyVersion,
      name: strategyMeta?.name ?? String(signal.strategyId),
    },
    symbol,
    exchangeSymbol,
    direction: signal.direction,
    timeframe: signal.timeframe,
    setupAt,
    publishedAt,
    entryZone: entryMin !== null && entryMax !== null ? { low: entryMin, high: entryMax } : null,
    entry: fillPrice !== null ? { price: fillPrice, at: fillAt } : null,
    // Фактические уровни после исполнения сохраняются отдельно от публикационных.
    execution: hasExecutionLevels ? {
      stopLoss: fillStopLoss,
      targets: fillTargetPrices?.map((price, index) => ({ level: index + 1, price })) ?? null,
    } : null,
    initialStopLoss: typeof signal.stopLoss === 'number' && Number.isFinite(signal.stopLoss) ? signal.stopLoss : null,
    targets: targetPrices.map((price, index) => ({ level: index + 1, price })),
    status: signal.status,
    statusAt: isoOrNull(signal.updatedAt),
    closedAt,
    outcome: outcomeExists ? {
      status: signal.status,
      exitReason: closeReason,
      exitPrice: typeof signal.closePrice === 'number' && Number.isFinite(signal.closePrice) ? signal.closePrice : null,
      resultR: typeof signal.resultR === 'number' && Number.isFinite(signal.resultR) ? signal.resultR : null,
      netResultR: typeof signal.netResultR === 'number' && Number.isFinite(signal.netResultR) ? signal.netResultR : null,
      pnlResultPct: typeof signal.pnlResultPct === 'number' && Number.isFinite(signal.pnlResultPct) ? signal.pnlResultPct : null,
      barsHeld: typeof signal.barsHeld === 'number' && Number.isFinite(signal.barsHeld) ? signal.barsHeld : null,
    } : null,
    progress: {
      tp1Hit: progress.tp1Hit === true,
      tp1HitAt: isoOrNull(progress.tp1HitAt),
      tp2Hit: progress.tp2Hit === true,
      tp2HitAt: isoOrNull(progress.tp2HitAt),
      breakevenArmed: progress.breakevenArmed === true,
      breakevenArmedAt: isoOrNull(progress.breakevenArmedAt),
      breakevenOccurred: Boolean(beEvent) || beProvenByOutcome,
      breakevenOccurredAt: isoOrNull(beEvent?.occurredAt) ?? (beProvenByOutcome ? closedAt : null),
      stopHit: progress.stopHit === true,
      stopHitAt: isoOrNull(progress.stopHitAt),
      currentStop: typeof progress.currentStop === 'number' && Number.isFinite(progress.currentStop)
        ? progress.currentStop
        : null,
      currentStopBasis: progress.currentStopBasis === 'BE_AT_ENTRY' ? 'BE_AT_ENTRY' : null,
    },
    events,
    provenanceStatus,
    dataSource: null,
    stale: isStale,
    staleReason: isStale ? scanner.staleReason : null,
    asOf: new Date(nowMs).toISOString(),
  };
}



/**
 * Mobile query mirrors the public `/api/signals` filters. With no strategy
 * filter it is the same complete PostgreSQL feed as the website; pair-screen
 * requests may still explicitly select V3.4.
 */
function parseSignalQuery(query) {
  let status;
  if (query.status !== undefined && query.status !== '') {
    status = typeof query.status === 'string' ? query.status : '';
    if (!SIGNAL_STATUSES.includes(status)) {
      return { ok: false, statusCode: 400, error: 'Invalid status filter' };
    }
  }

  let strategyId;
  if (query.strategy !== undefined && query.strategy !== '') {
    strategyId = typeof query.strategy === 'string' ? query.strategy : '';
    if (!isKnownStrategyId(strategyId)) {
      return { ok: false, statusCode: 400, error: 'Invalid strategy filter' };
    }
  }

  let statuses;
  if (query.open !== undefined && query.open !== '') {
    if (query.open !== 'true' && query.open !== 'false') {
      return { ok: false, statusCode: 400, error: 'Invalid open filter' };
    }
    // Like GET /api/signals, status and open are independent filters whose
    // intersection is evaluated by signalRepository (empty result if disjoint).
    statuses = [...(query.open === 'true' ? OPEN_SIGNAL_STATUSES : CLOSED_SIGNAL_STATUSES)];
  }

  const limitResult = parseBoundedInteger(query.limit, { min: 1, max: MAX_SIGNALS_LIMIT, fallback: 50 });
  if (!limitResult.ok) return { ok: false, statusCode: 400, error: 'Invalid limit' };
  const cursorRaw = query.offset ?? query.cursor;
  const offsetResult = parseBoundedInteger(cursorRaw, { min: 0, max: MAX_SIGNALS_OFFSET, fallback: 0 });
  if (!offsetResult.ok) return { ok: false, statusCode: 400, error: 'Invalid cursor' };

  let symbol;
  if (query.symbol !== undefined && query.symbol !== '') {
    symbol = normalizePairSymbol(query.symbol);
    if (!symbol) return { ok: false, statusCode: 400, error: 'Invalid signal symbol' };
  }

  let direction;
  if (query.direction !== undefined && query.direction !== '') {
    direction = typeof query.direction === 'string' ? query.direction.toUpperCase() : '';
    if (direction !== 'LONG' && direction !== 'SHORT') {
      return { ok: false, statusCode: 400, error: 'Invalid direction' };
    }
  }

  return {
    ok: true,
    filters: {
      ...(strategyId ? { strategyId } : {}),
      ...(status ? { status } : {}),
      ...(statuses?.length ? { statuses } : {}),
      ...(symbol ? { symbol } : {}),
      ...(direction ? { direction } : {}),
    },
    limit: limitResult.value,
    offset: offsetResult.value,
  };
}

router.get('/meta', async (_req, res, next) => {
  try {
    const state = await getStrategyState(V34_MOBILE_STRATEGY_ID);
    res.json(getMetaPayload(state));
  } catch (error) {
    next(error);
  }
});

router.get('/signals', async (req, res, next) => {
  try {
    const parsed = parseSignalQuery(req.query);
    if (!parsed.ok) return res.status(parsed.statusCode).json({ error: parsed.error });

    const upstreamUrl = getV34UpstreamUrl();
    if (upstreamUrl) {
      try {
        const incompatible = parsed.filters.status && parsed.filters.statuses && !parsed.filters.statuses.includes(parsed.filters.status);
        const otherStrategy = parsed.filters.strategyId && parsed.filters.strategyId !== V34_MOBILE_STRATEGY_ID;
        let items = [];
        let total = 0;
        let upstream = null;
        if (!incompatible && !otherStrategy) {
          let cursor;
          let skipped = 0;
          const seen = new Set();
          do {
            upstream = await fetchV34SignalsList(upstreamUrl, {
              symbol: parsed.filters.symbol,
              status: parsed.filters.status ?? parsed.filters.statuses?.join(','),
              direction: parsed.filters.direction,
              limit: Math.min(100, parsed.offset - skipped + parsed.limit - items.length), cursor,
            });
            if (!Number.isInteger(upstream.total) || upstream.total < 0) throw new V34UpstreamError('V3.4 upstream total is unavailable');
            total = upstream.total;
            const skip = Math.min(upstream.items.length, Math.max(0, parsed.offset - skipped));
            skipped += skip;
            items.push(...upstream.items.slice(skip).map((item) => ({ ...item, provenanceStatus: item.provenanceStatus ?? item.provenance_status ?? 'UNKNOWN' })));
            const next = upstream.nextCursor;
            if (!next || items.length >= parsed.limit) break;
            if (seen.has(next) || !upstream.items.length) throw new V34UpstreamError('V3.4 upstream pagination is invalid');
            seen.add(next); cursor = next;
          } while (true);
        }
        return res.json({
          items,
          count: items.length,
          total,
          limit: parsed.limit,
          nextCursor: parsed.offset + items.length < total ? String(parsed.offset + items.length) : null,
          asOf: upstream?.asOf || new Date().toISOString(),
          stale: Boolean(upstream?.stale),
          staleReason: upstream?.staleReason ?? null,
          scannerEnabled: true,
          producerEnabled: true,
          enabledStrategyIds: [V34_MOBILE_STRATEGY_ID],
          source: 'primary-server',
        });
      } catch (err) {
        if (err instanceof V34UpstreamError) {
          return res.status(err.statusCode).json({ error: err.code, message: err.message });
        }
        throw err;
      }
    }

    const [signals, total, strategyStates] = await Promise.all([
      listSignals({ ...parsed.filters, limit: parsed.limit, offset: parsed.offset }),
      countSignals(parsed.filters),
      listStrategyStates(),
    ]);
    const stateById = new Map(strategyStates.map((state) => [state.strategyId, state]));
    const scopeStates = parsed.filters.strategyId
      ? strategyStates.filter((state) => state.strategyId === parsed.filters.strategyId)
      : strategyStates;
    const producerStates = scopeStates.filter((state) => state.enabled);
    const enabledStrategyIds = producerStates.map((state) => state.strategyId);
    const nowMs = Date.now();
    const items = signals.map((signal) => toMobileSignal(
      signal,
      getScannerSnapshot(stateById.get(signal.strategyId) ?? null, nowMs),
      nowMs,
    ));
    const nextOffset = parsed.offset + items.length;
    const staleStates = producerStates
      .map((state) => getScannerSnapshot(state, nowMs))
      .filter((scanner) => scanner.dataStatus === 'stale' || scanner.dataStatus === 'error');
    const stale = staleStates.length > 0;
    const staleReason = stale
      ? [...new Set(staleStates.map((scanner) => scanner.staleReason).filter(Boolean))].join(' ')
      : null;
    const producerEnabled = enabledStrategyIds.length > 0;

    res.json({
      items,
      count: items.length,
      total,
      limit: parsed.limit,
      nextCursor: nextOffset < total ? String(nextOffset) : null,
      asOf: new Date(nowMs).toISOString(),
      stale,
      staleReason,
      // scannerEnabled остаётся совместимым alias; оба поля относятся к
      // области фильтра, а не только к стратегии V3.4.
      scannerEnabled: producerEnabled,
      producerEnabled,
      enabledStrategyIds,
      source: 'primary-server',
    });
  } catch (error) {
    next(error);
  }
});

router.get('/signals/:id', async (req, res, next) => {
  try {
    const upstreamUrl = getV34UpstreamUrl();
    if (upstreamUrl ? !/^[A-Z0-9_-]{6,120}$/i.test(req.params.id) : !isSignalIdShape(req.params.id)) {
      return res.status(400).json({ error: 'Invalid signal id' });
    }
    if (upstreamUrl) {
      try {
        const signal = await fetchV34SignalDetail(upstreamUrl, req.params.id);
        if (!signal) return res.status(404).json({ error: 'Signal not found' });
        return res.json({ signal: { ...signal, provenanceStatus: signal.provenanceStatus ?? signal.provenance_status ?? 'UNKNOWN' }, source: 'primary-server' });
      } catch (err) {
        if (err instanceof V34UpstreamError) {
          return res.status(err.statusCode).json({ error: err.code, message: err.message });
        }
        throw err;
      }
    }
    const signal = await getSignalWithProgressById(req.params.id);
    if (!signal) {
      return res.status(404).json({ error: 'Signal not found' });
    }
    const state = await getStrategyState(signal.strategyId);
    res.json({ signal: toMobileSignal(signal, getScannerSnapshot(state)) });
  } catch (error) {
    next(error);
  }
});

router.get('/candles', marketDataLimiter, async (req, res, next) => {
  try {
    const state = await getStrategyState(V34_MOBILE_STRATEGY_ID);
    const allowedSymbols = getAllowedSymbols(state);
    const exchangeSymbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : '';
    if (!allowedSymbols.includes(exchangeSymbol)) {
      return res.status(400).json({ error: 'Symbol is not in the V3.4 server universe' });
    }

    const interval = typeof req.query.interval === 'string' ? req.query.interval : '1h';
    if (!Object.hasOwn(V34_MOBILE_INTERVALS, interval)) {
      return res.status(400).json({ error: 'Interval must be 1h or 4h' });
    }
    const limitResult = parseBoundedInteger(req.query.limit, { min: 20, max: 300, fallback: 120 });
    if (!limitResult.ok) return res.status(400).json({ error: 'Limit must be between 20 and 300' });

    const upstream = await requestMarketData(BINANCE_KLINES_PATH, new URLSearchParams({
      symbol: exchangeSymbol,
      interval,
      limit: String(limitResult.value),
    }));
    if (upstream.status < 200 || upstream.status >= 300) {
      return res.status(upstream.status).json({ error: 'Binance Spot candle source is unavailable' });
    }
    if (!Array.isArray(upstream.body) || upstream.body.length === 0) {
      return res.status(502).json({ error: 'Binance returned no candles' });
    }

    const nowMs = Date.now();
    const candles = [];
    for (const row of upstream.body) {
      if (!Array.isArray(row) || row.length < 7) {
        return res.status(502).json({ error: 'Binance returned an invalid candle' });
      }
      const openTime = Number(row[0]);
      const closeTime = Number(row[6]);
      const open = Number(row[1]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      const volume = Number(row[5]);
      if (![openTime, closeTime, open, high, low, close, volume].every(Number.isFinite) || high < low) {
        return res.status(502).json({ error: 'Binance returned an invalid candle' });
      }
      candles.push({
        time: Math.floor(openTime / 1_000),
        open,
        high,
        low,
        close,
        volume,
        closed: closeTime < nowMs,
      });
    }

    const lastCloseTime = Number(upstream.body[upstream.body.length - 1][6]);
    const stale = nowMs - lastCloseTime > V34_MOBILE_INTERVALS[interval] * 2;
    const staleReason = stale ? `Последняя свеча ${interval} старше двух интервалов.` : null;
    if (upstream.cacheSeconds) res.set('Cache-Control', `public, max-age=${upstream.cacheSeconds}`);

    res.json({
      symbol: pairName(exchangeSymbol),
      exchangeSymbol,
      interval,
      limit: limitResult.value,
      count: candles.length,
      candles,
      source: { id: 'binance-spot-public-klines', exchange: 'Binance', isFallback: false },
      asOf: new Date(nowMs).toISOString(),
      stale,
      staleReason,
    });
  } catch (error) {
    next(error);
  }
});

export const __internals = {
  getAllowedSymbols,
  getMetaPayload,
  getScannerSnapshot,
  normalizePairSymbol,
  parseSignalQuery,
  toMobileSignal,
};

export default router;
