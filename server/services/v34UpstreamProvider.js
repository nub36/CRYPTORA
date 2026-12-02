/**
 * Read-only provider for the standalone V3.4 loopback API (127.0.0.1:8080).
 *
 * When V34_UPSTREAM_URL is configured, both the website feed (GET /api/signals)
 * and the mobile API (GET /api/v1/signals, GET /api/v1/signals/:id) read from
 * the same authoritative V3.4 upstream without writing to PostgreSQL or
 * spawning a second scanner.
 */

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const DEFAULT_TIMEOUT_MS = 5_000;

export class V34UpstreamError extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.name = 'V34UpstreamError';
    this.statusCode = statusCode;
    this.code = 'V34_UPSTREAM_UNAVAILABLE';
  }
}

export function getV34UpstreamUrl(env = process.env) {
  const raw = typeof env.V34_UPSTREAM_URL === 'string' ? env.V34_UPSTREAM_URL.trim() : '';
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new V34UpstreamError(`Invalid V34_UPSTREAM_URL: ${raw}`, 500);
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!['http:', 'https:'].includes(parsed.protocol) || !LOOPBACK_HOSTS.has(host)) {
    throw new V34UpstreamError('V34_UPSTREAM_URL must use a loopback host (127.0.0.1, localhost, ::1)', 500);
  }
  return parsed.origin;
}

async function fetchUpstreamJson(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { accept: 'application/json' },
      redirect: 'error',
    });
  } catch (err) {
    const reason = err?.name === 'AbortError' ? 'timeout' : (err?.message || 'network error');
    throw new V34UpstreamError(`V3.4 upstream unavailable (${reason})`, 503);
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 404) {
    return { status: 404, body: null };
  }
  if (!response.ok) {
    throw new V34UpstreamError(`V3.4 upstream returned HTTP ${response.status}`, 502);
  }
  try {
    const body = await response.json();
    return { status: response.status, body };
  } catch {
    throw new V34UpstreamError('V3.4 upstream returned invalid JSON', 502);
  }
}

/**
 * Maps a V3.4 SignalView into the website's /api/signals row shape,
 * preserving the exact upstream id, status, direction, and levels.
 */
export function mapV34SignalToSiteRow(item) {
  const targets = Array.isArray(item.targets) ? item.targets.map((t) => typeof t === 'number' ? t : t.price) : null;
  return {
    id: item.id,
    strategyId: item.strategy?.id ?? item.strategyId ?? item.strategy_id ?? null,
    strategyVersion: item.strategy?.version ?? item.strategyVersion ?? item.strategy_version ?? null,
    engineSetupId: item.engineSetupId ?? item.engine_setup_id ?? null,
    symbol: item.symbol, timeframe: item.timeframe, direction: item.direction, status: item.status,
    signalCandleTs: item.setupAt ?? item.signalCandleTs ?? item.signal_candle_ts ?? null,
    createdAt: item.publishedAt ?? item.createdAt ?? item.created_at ?? null,
    updatedAt: item.statusAt ?? item.updatedAt ?? item.updated_at ?? null,
    entryType: item.entryType ?? item.entry_type ?? null,
    validForBars: item.validForBars ?? item.valid_for_bars ?? null,
    exitRule: item.exitRule ?? item.exit_rule ?? null,
    entryMin: item.entryZone?.low ?? item.entryMin ?? item.entry_min ?? null,
    entryMax: item.entryZone?.high ?? item.entryMax ?? item.entry_max ?? null,
    stopLoss: item.initialStopLoss ?? item.stopLoss ?? item.stop_loss ?? null,
    targets, tp1: targets?.[0] ?? item.tp1 ?? null, tp2: targets?.[1] ?? item.tp2 ?? null,
    fillPrice: item.entry?.price ?? item.fillPrice ?? item.fill_price ?? null,
    filledAt: item.entry?.at ?? item.filledAt ?? item.filled_at ?? null,
    fillStop: item.execution?.stopLoss ?? item.fillStop ?? item.fill_stop ?? null,
    fillTargets: item.execution?.targets?.map((t) => typeof t === 'number' ? t : t.price) ?? item.fillTargets ?? item.fill_targets ?? null,
    closedAt: item.closedAt ?? item.closed_at ?? null,
    closeReason: item.outcome?.exitReason ?? item.closeReason ?? item.close_reason ?? null,
    closePrice: item.outcome?.exitPrice ?? item.closePrice ?? item.close_price ?? null,
    resultR: item.outcome?.resultR ?? item.resultR ?? item.result_r ?? null,
    netResultR: item.outcome?.netResultR ?? item.netResultR ?? item.net_result_r ?? null,
    pnlResultPct: item.outcome?.pnlResultPct ?? item.pnlResultPct ?? item.pnl_result_pct ?? null,
    barsHeld: item.outcome?.barsHeld ?? item.barsHeld ?? item.bars_held ?? null,
    provenanceStatus: item.provenanceStatus ?? item.provenance_status ?? 'UNKNOWN',
    metadata: item.metadata ?? null, hash: item.hash ?? null,
    previousHash: item.previousHash ?? item.previous_hash ?? null,
    outcomeHash: item.outcomeHash ?? item.outcome_hash ?? null,
    chainVersion: item.chainVersion ?? item.chain_version ?? null,
    testRunId: item.testRunId ?? item.test_run_id ?? null,
    progress: item.progress ?? undefined,
    lifecycleEvents: Array.isArray(item.events) ? item.events.map((e) => ({ eventType: e.type, occurredAt: e.occurredAt })) : item.lifecycleEvents,
  };
}

export async function fetchV34SignalsList(upstreamUrl, query = {}) {
  const qs = new URLSearchParams();
  if (query.symbol) qs.set('symbol', String(query.symbol));
  if (query.status) qs.set('status', String(query.status));
  if (query.direction) qs.set('direction', String(query.direction));
  if (query.limit !== undefined) qs.set('limit', String(query.limit));
  if (query.cursor) qs.set('cursor', String(query.cursor));

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const { body } = await fetchUpstreamJson(`${upstreamUrl}/api/v1/signals${suffix}`);
  if (!body || !Array.isArray(body.items)) {
    throw new V34UpstreamError('V3.4 upstream signals response has invalid shape', 502);
  }
  return body;
}

export async function fetchV34SignalDetail(upstreamUrl, id) {
  const { status, body } = await fetchUpstreamJson(`${upstreamUrl}/api/v1/signals/${encodeURIComponent(id)}`);
  if (status === 404) return null;
  const signal = body?.signal ?? body;
  if (!signal || typeof signal.id !== 'string') {
    throw new V34UpstreamError('V3.4 upstream signal detail has invalid shape', 502);
  }
  return signal;
}
