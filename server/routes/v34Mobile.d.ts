/** Типизированный контракт для server/routes/v34Mobile.js. */
import type { Router } from 'express';

export const V34_MOBILE_STRATEGY_ID: string;
export const V34_MOBILE_INTERVALS: Readonly<Record<'1h' | '4h', number>>;

export interface V34ScannerSnapshot {
  enabled: boolean;
  status: string;
  scanIntervalSeconds: number;
  lastScanAt: string | null;
  lastSignalAt: string | null;
  lastSuccessfulScanAt: string | null;
  hasError: boolean;
  dataStatus: 'fresh' | 'stale' | 'error' | 'unknown';
  staleReason: string | null;
}

export interface V34MobileEngineMeta extends V34ScannerSnapshot {
  scanIntervalMs: number;
  scanStaleAfterMs: number;
}

export interface V34MobileMetaPayload {
  apiVersion: string;
  serverVersion: string;
  minAppVersion: string;
  serverTime: string;
  strategy: {
    id: string;
    version: string;
    name: string;
    nameRu: string;
    badge: string;
    badgeLabel: string;
    timeframes: { exec: string; context: string[] };
  };
  universe: {
    symbols: string[];
    defaultSymbols: string[];
    quote: string;
    pairs: Array<{ symbol: string; exchangeSymbol: string }>;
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
  engine: V34MobileEngineMeta;
  push: {
    enabled: boolean;
    configured: boolean;
    missing: string[];
    reason: string | null;
  };
  statuses: { all: string[]; open: string[]; closed: string[] };
  disclaimer: string;
}

export const __internals: {
  getAllowedSymbols(state: unknown): string[];
  getMetaPayload(state: unknown, nowMs?: number): V34MobileMetaPayload;
  getScannerSnapshot(state: unknown, nowMs?: number): V34ScannerSnapshot;
  normalizePairSymbol(raw: unknown): string | null;
  parseSignalQuery(query: Record<string, unknown>, allowedPairs: string[]): any;
  toMobileSignal(signal: Record<string, unknown>, scanner: V34ScannerSnapshot, nowMs?: number): Record<string, any>;
};

declare const router: Router;
export default router;
