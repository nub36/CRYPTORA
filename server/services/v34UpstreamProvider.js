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
  const targets = Array.isArray(item.targets) ? item.targets.map((t) => t.price) : [];
  return {
    id: item.id,
    strategy_id: item.strategy?.id || 'V3_4_HTF_ZONE_MITIGATION_QUALITY',
    strategy_version: item.strategy?.version || '3.4',
    symbol: item.symbol,
    timeframe: item.timeframe || '1h',
    direction: item.direction,
    status: item.status,
    signal_candle_ts: item.setupAt || item.publishedAt,
    published_at: item.publishedAt,
    entry_min: item.entryZone?.low ?? null,
    entry_max: item.entryZone?.high ?? null,
    stop_loss: item.initialStopLoss ?? null,
    targets,
    tp1: targets[0] ?? null,
    tp2: targets[1] ?? null,
    fill_price: item.entry?.price ?? null,
    filled_at: item.entry?.at ?? null,
    closed_at: item.closedAt ?? null,
    exit_reason: item.outcome?.exitReason ?? null,
    exit_price: item.outcome?.exitPrice ?? null,
    result_r: item.outcome?.resultR ?? null,
    net_result_r: item.outcome?.netResultR ?? null,
    pnl_result_pct: item.outcome?.pnlResultPct ?? null,
    bars_held: item.outcome?.barsHeld ?? null,
    provenance_status: item.provenanceStatus || 'VERIFIED',
  };
}

export async function fetchV34SignalsList(upstreamUrl, query = {}) {
  const qs = new URLSearchParams();
  if (query.symbol) qs.set('symbol', String(query.symbol));
  if (query.status) qs.set('status', String(query.status));
  if (query.open !== undefined && query.open !== '') qs.set('open', String(query.open));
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
  if (!body || typeof body.id !== 'string') {
    throw new V34UpstreamError('V3.4 upstream signal detail has invalid shape', 502);
  }
  return body;
}
