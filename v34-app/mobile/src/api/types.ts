/**
 * DTO read-only API-адаптера основного backend: server/routes/v34Mobile.js.
 *
 * Принцип: клиент НИЧЕГО не досчитывает. Отсутствующий уровень — null, и
 * подставлять вместо него другую цену запрещено. Все уровни, статусы и времена
 * событий приходят с сервера.
 */

export interface SignalTarget {
  level: number;
  price: number;
}

export interface SignalProgress {
  tp1Hit: boolean;
  tp1HitAt: string | null;
  tp2Hit: boolean;
  tp2HitAt: string | null;
  /** Стоп переведён в безубыток и ДЕЙСТВУЕТ (позиция открыта). */
  breakevenArmed: boolean;
  breakevenArmedAt: string | null;
  /** Безубыток БЫЛ — в том числе у закрытой сделки (это история, не уровень). */
  breakevenOccurred: boolean;
  breakevenOccurredAt: string | null;
  stopHit: boolean;
  stopHitAt: string | null;
  /** Действующий стоп: null, если сервер не может его доказать. */
  currentStop: number | null;
  currentStopBasis: 'BE_AT_ENTRY' | null;
}

export interface SignalOutcomeView {
  status: string;
  exitReason: string | null;
  exitPrice: number | null;
  resultR: number | null;
  netResultR: number | null;
  pnlResultPct: number | null;
  barsHeld: number | null;
}

export type SignalEventType =
  | 'NEW_SIGNAL' | 'FILL' | 'TP1' | 'TP2' | 'BREAKEVEN' | 'STOP_LOSS' | 'CLOSED' | 'CANCELLED';

export interface SignalEventView {
  type: SignalEventType;
  occurredAt: string | null;
}

export type SignalDirection = 'LONG' | 'SHORT';

export type SignalStatus =
  | 'ACTIVE' | 'FILLED' | 'TARGET_REACHED' | 'INVALIDATED'
  | 'CLOSED' | 'EXPIRED' | 'CANCELLED' | 'UNRESOLVED';

export type SignalProvenanceStatus = 'VERIFIED' | 'MISMATCH' | 'UNKNOWN';

export interface SignalView {
  id: string;
  strategy: { id: string; version: string | null; name: string };
  symbol: string;
  exchangeSymbol: string;
  direction: SignalDirection;
  timeframe: string;
  setupAt: string;
  publishedAt: string;
  entryZone: { low: number; high: number } | null;
  entry: { price: number; at: string | null } | null;
  /** Отдельные эффективные уровни после входа; null = сервер их не прислал. */
  execution: { stopLoss: number | null; targets: SignalTarget[] | null } | null;
  /** null = серверного стопа нет. НЕ равно цене входа. */
  initialStopLoss: number | null;
  targets: SignalTarget[];
  status: SignalStatus;
  statusAt: string | null;
  closedAt: string | null;
  outcome: SignalOutcomeView | null;
  progress: SignalProgress;
  events: SignalEventView[];
  /** Статус происхождения из той же строки signals, что и на сайте. */
  provenanceStatus: SignalProvenanceStatus;
  dataSource: { exchange: string; isFallback: boolean } | null;
  stale: boolean;
  staleReason: string | null;
  asOf: string;
}

/** Свеча с сервера. Время — секунды Unix (начало бара). */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /** Бар закрыт на момент ответа сервера. */
  closed: boolean;
}

/** Ответ GET /api/v1/candles. */
export interface CandlesResponse {
  symbol: string;
  exchangeSymbol: string;
  interval: '1h' | '4h';
  limit: number;
  count: number;
  candles: Candle[];
  source: { id: string; exchange: string; isFallback: boolean } | null;
  asOf: string;
  stale: boolean;
  staleReason: string | null;
}

/** Витринная пара из канонической конфигурации V3.4 (её задаёт сервер). */
export interface PairInfo {
  symbol: string;
  exchangeSymbol: string;
}

export interface SignalsListResponse {
  items: SignalView[];
  count: number;
  total: number;
  limit: number;
  nextCursor: string | null;
  asOf: string;
  stale: boolean;
  staleReason: string | null;
  /** Совместимое имя; отражает стратегию-производитель в текущей области фильтра. */
  scannerEnabled: boolean;
  producerEnabled: boolean;
  enabledStrategyIds: string[];
  source: 'primary-server';
}

export interface MetaStrategyInfo {
  id: string;
  version: string;
  name: string;
  nameRu: string;
  badge: string;
  badgeLabel: string;
  timeframes: { exec: string; context: string[] };
}

/** Ответ GET /api/v1/meta, собранный первичным backend CRYPTORA. */
export interface MetaResponse {
  apiVersion: string;
  serverVersion: string;
  minAppVersion: string;
  serverTime: string;
  strategy: MetaStrategyInfo;
  universe: {
    symbols: string[];
    defaultSymbols: string[];
    quote: string;
    pairs: PairInfo[];
  };
  marketData: {
    id: string;
    exchange: string;
    venue: string;
    baseUrl: string;
    readOnly: boolean;
    apiKeysRequired: boolean;
    orderPlacement: boolean;
    feeVenueAssumed: string;
    requestTimeoutMs: number;
  };
  engine: {
    enabled: boolean;
    status: string;
    scanIntervalSeconds: number;
    scanIntervalMs: number;
    scanStaleAfterMs: number;
    lastScanAt: string | null;
    lastSignalAt: string | null;
    lastSuccessfulScanAt: string | null;
    hasError: boolean;
    dataStatus: 'fresh' | 'stale' | 'error' | 'unknown';
    staleReason: string | null;
  };
  push: {
    enabled: boolean;
    configured: boolean;
    missing: string[];
    reason: string | null;
  };
  statuses: { all: string[]; open: string[]; closed: string[] };
  disclaimer: string;
}
