/**
 * CRYPTORA — Публичное чтение сигналов.
 *
 * GET /api/signals?symbol=&strategy=&status=&open=&direction=&limit=&offset=
 * GET /api/signals/:id — один сигнал по `signals.id` (deep-link колокольчика)
 *
 * Данные берутся из PostgreSQL (миграции 007 + 009), а не из localStorage
 * браузера. Чтение публичное и только на чтение: торговля не выполняется,
 * ордеров нет.
 *
 * Контракт для будущего Signals UI (источник истины — этот эндпоинт):
 *  • лента ограничена: `limit` ≤ 200 (по умолчанию 50) + `offset` ≤ 5000,
 *    бесконечная история одним ответом не отдаётся;
 *  • порядок детерминирован: новые сверху (`created_at DESC, id DESC`);
 *  • `total` — сколько всего строк под фильтром (для честной пагинации);
 *  • `appliedFilters` — что реально применено (нормализация символа видна);
 *  • домен статуса отдаётся в ответе (`statuses`, `openStatuses`), чтобы UI не
 *    хардкодил состояния и не выдумывал свои;
 *  • уровни сигнала — только посчитанные стратегией: `entryMin`/`entryMax`,
 *    `stopLoss`, `targets` (вся лестница TP1..TPn), а после исполнения —
 *    `fillPrice`/`fillStop`/`fillTargets`. Никаких «приблизительных» уровней
 *    эндпоинт не возвращает и не досчитывает.
 *  • lifecycle-прогресс — аддитивно и обратно совместимо: `lifecycleEvents`
 *    (подтверждённые события журнала ЭТОГО сигнала) и `progress` (их
 *    интерпретация: tp1Hit/tp2Hit/stopHit/breakevenArmed/currentStop).
 *    Читается одним batch-запросом на страницу (N+1 нет); старые клиенты
 *    поля игнорируют. Действующий стоп отдаётся, только когда доказуем.
 */

import { Router } from 'express';
import {
  fetchV34SignalsList,
  fetchV34SignalDetail,
  getV34UpstreamUrl,
  mapV34SignalToSiteRow,
  V34UpstreamError,
} from '../services/v34UpstreamProvider.js';
import {
  listSignals,
  countSignals,
  getSignalWithProgressById,
  isSignalIdShape,
  SIGNAL_STATUSES,
  OPEN_SIGNAL_STATUSES,
  CLOSED_SIGNAL_STATUSES,
  MAX_SIGNALS_LIMIT,
  DEFAULT_SIGNALS_LIMIT,
  MAX_SIGNALS_OFFSET,
} from '../services/signalRepository.js';
import { isKnownStrategyId, KNOWN_STRATEGY_IDS } from '../services/strategyCatalog.js';
import { getSignalStatistics, STATISTICS_PERIODS, TEST_RUN_NONE } from '../services/signalStatistics.js';
import {
  isTestRunIdShape,
  listStrategyTestRuns,
  TEST_RUN_STATUSES,
} from '../services/strategyTestRuns.js';
import { signalMonitorStatus } from '../services/signalMonitor/signalMonitor.js';

const router = Router();

const DIRECTIONS = new Set(['LONG', 'SHORT']);

/** Цитата канонической вселенной — спот USDT (см. docs/MARKET_DATA.md). */
const QUOTE = 'USDT';

/**
 * Приводит параметр символа к форме, в которой сигналы хранятся ('BTC/USDT').
 *
 * Принимаются три формы, потому что в продукте сосуществуют биржевой символ
 * (scan universe: 'BTCUSDT') и пара (реестр/журнал: 'BTC/USDT'). Неизвестная
 * форма отклоняется: молча вернуть пустой список означало бы «нет сигналов»
 * вместо «неверный запрос».
 *
 * @param {string} raw
 * @returns {{ok: true, value: string} | {ok: false, reason: string}}
 */
export function normalizeSymbolParam(raw) {
  const value = String(raw).trim().toUpperCase();
  if (value.length === 0 || value.length > 32) return { ok: false, reason: 'length' };
  if (!/^[A-Z0-9/]+$/.test(value)) return { ok: false, reason: 'charset' };

  if (value.includes('/')) {
    return /^[A-Z0-9]{2,20}\/[A-Z0-9]{2,10}$/.test(value)
      ? { ok: true, value }
      : { ok: false, reason: 'pair shape' };
  }
  if (value.endsWith(QUOTE) && value.length > QUOTE.length) {
    return { ok: true, value: `${value.slice(0, -QUOTE.length)}/${QUOTE}` };
  }
  return /^[A-Z0-9]{2,20}$/.test(value)
    ? { ok: true, value: `${value}/${QUOTE}` }
    : { ok: false, reason: 'symbol shape' };
}

/** Целое число из query-параметра в заданных границах. */
function parseBoundedInt(raw, { min, max, fallback }) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: fallback };
  if (!/^\d+$/.test(String(raw).trim())) return { ok: false, reason: 'not an integer' };
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || n < min || n > max) return { ok: false, reason: `out of range ${min}..${max}` };
  return { ok: true, value: n };
}

router.get('/', async (req, res, next) => {
  try {
    const { strategy, status, symbol, direction, limit, offset, open } = req.query;

    if (status !== undefined && !SIGNAL_STATUSES.includes(String(status))) {
      return res.status(400).json({
        error: 'INVALID_STATUS',
        message: `status must be one of: ${SIGNAL_STATUSES.join(', ')}`,
      });
    }

    if (strategy !== undefined && strategy !== '' && !isKnownStrategyId(String(strategy))) {
      // Раньше неизвестная стратегия молча давала пустой список: «нет сигналов»
      // вместо «нет такой стратегии».
      return res.status(400).json({
        error: 'INVALID_STRATEGY',
        message: `strategy must be one of: ${[...KNOWN_STRATEGY_IDS].join(', ')}`,
      });
    }

    if (direction !== undefined && direction !== '' && !DIRECTIONS.has(String(direction).toUpperCase())) {
      return res.status(400).json({
        error: 'INVALID_DIRECTION',
        message: 'direction must be LONG or SHORT',
      });
    }

    if (open !== undefined && open !== '' && !['true', 'false'].includes(String(open))) {
      return res.status(400).json({
        error: 'INVALID_OPEN',
        message: 'open must be true (ACTIVE + FILLED) or false (terminal states)',
      });
    }

    let normalizedSymbol;
    if (symbol !== undefined && symbol !== '') {
      const parsed = normalizeSymbolParam(symbol);
      if (!parsed.ok) {
        return res.status(400).json({
          error: 'INVALID_SYMBOL',
          message: `symbol must look like 'BTC/USDT' or 'BTCUSDT' (${parsed.reason})`,
        });
      }
      normalizedSymbol = parsed.value;
    }

    const parsedLimit = parseBoundedInt(limit, {
      min: 1, max: MAX_SIGNALS_LIMIT, fallback: DEFAULT_SIGNALS_LIMIT,
    });
    if (!parsedLimit.ok) {
      return res.status(400).json({
        error: 'INVALID_LIMIT',
        message: `limit ${parsedLimit.reason} (max ${MAX_SIGNALS_LIMIT})`,
      });
    }
    const parsedOffset = parseBoundedInt(offset, { min: 0, max: MAX_SIGNALS_OFFSET, fallback: 0 });
    if (!parsedOffset.ok) {
      return res.status(400).json({
        error: 'INVALID_OFFSET',
        message: `offset ${parsedOffset.reason} (max ${MAX_SIGNALS_OFFSET})`,
      });
    }

    const filters = {
      strategyId: typeof strategy === 'string' && strategy ? strategy : undefined,
      status: typeof status === 'string' && status ? status : undefined,
      // «Открытые» = ACTIVE + FILLED (тот же смысл, что у ledger.getActiveSetups()),
      // «закрытые» = терминальные состояния.
      statuses:
        open === 'true' ? [...OPEN_SIGNAL_STATUSES] : open === 'false' ? [...CLOSED_SIGNAL_STATUSES] : undefined,
      symbol: normalizedSymbol,
      direction:
        typeof direction === 'string' && direction ? String(direction).toUpperCase() : undefined,
    };

    const upstreamUrl = getV34UpstreamUrl();
    if (upstreamUrl) {
      try {
        // The standalone API uses keyset cursors and caps each page at 100.
        // Translate the site's bounded offset without pretending a page is the total.
        const statusSet = filters.statuses;
        const incompatible = filters.status && statusSet && !statusSet.includes(filters.status);
        const otherStrategy = filters.strategyId && filters.strategyId !== 'V3_4_HTF_ZONE_MITIGATION_QUALITY';
        let signals = [];
        let total = 0;
        if (!incompatible && !otherStrategy) {
          let cursor;
          let skipped = 0;
          const seenCursors = new Set();
          do {
            const remaining = parsedOffset.value - skipped + parsedLimit.value - signals.length;
            const upstream = await fetchV34SignalsList(upstreamUrl, {
              symbol: normalizedSymbol,
              status: filters.status ?? statusSet?.join(','),
              direction: filters.direction,
              limit: Math.min(100, remaining), cursor,
            });
            if (!Number.isInteger(upstream.total) || upstream.total < 0) throw new V34UpstreamError('V3.4 upstream total is unavailable');
            total = upstream.total;
            const skip = Math.min(upstream.items.length, Math.max(0, parsedOffset.value - skipped));
            skipped += skip;
            signals.push(...upstream.items.slice(skip).map(mapV34SignalToSiteRow));
            const next = upstream.nextCursor;
            if (!next || signals.length >= parsedLimit.value) break;
            if (seenCursors.has(next) || !upstream.items.length) throw new V34UpstreamError('V3.4 upstream pagination is invalid');
            seenCursors.add(next);
            cursor = next;
          } while (true);
        }
        return res.json({
          signals,
          count: signals.length,
          total,
          limit: parsedLimit.value,
          offset: parsedOffset.value,
          maxLimit: MAX_SIGNALS_LIMIT,
          ordering: 'created_at_desc',
          appliedFilters: {
            strategyId: filters.strategyId ?? null,
            status: filters.status ?? null,
            open: open === 'true' ? true : open === 'false' ? false : null,
            symbol: filters.symbol ?? null,
            direction: filters.direction ?? null,
          },
          statuses: [...SIGNAL_STATUSES],
          openStatuses: [...OPEN_SIGNAL_STATUSES],
          source: 'v34-upstream',
        });
      } catch (err) {
        if (err instanceof V34UpstreamError) {
          return res.status(err.statusCode).json({ error: err.code, message: err.message });
        }
        throw err;
      }
    }

    const [signals, total] = await Promise.all([
      listSignals({ ...filters, limit: parsedLimit.value, offset: parsedOffset.value }),
      countSignals(filters),
    ]);

    res.json({
      signals,
      count: signals.length,
      total,
      limit: parsedLimit.value,
      offset: parsedOffset.value,
      maxLimit: MAX_SIGNALS_LIMIT,
      ordering: 'created_at_desc',
      appliedFilters: {
        strategyId: filters.strategyId ?? null,
        status: filters.status ?? null,
        open: open === 'true' ? true : open === 'false' ? false : null,
        symbol: filters.symbol ?? null,
        direction: filters.direction ?? null,
      },
      // Домен состояний — из репозитория (единый источник), а не из UI.
      statuses: [...SIGNAL_STATUSES],
      openStatuses: [...OPEN_SIGNAL_STATUSES],
      source: 'server',
    });
  } catch (e) {
    next(e);
  }
});

/**
 * GET /api/signals/test-runs?strategyId=… — периоды тестирования стратегии.
 *
 * Публичное ЧТЕНИЕ: UI статистики предлагает варианты «Текущий тестовый
 * период» и предыдущие периоды, а фильтр статистики — это
 * `test_run_id = <run id>` (authoritative membership), поэтому клиенту нужны
 * id периодов и их границы. Никаких параметров стратегий и секретов здесь нет:
 * только идентичность периодов и число сигналов-членов.
 *
 * Стратегия обязательна: периоды существуют только в рамках одной стратегии,
 * «все периоды всех стратегий» — неосмысленный список.
 */
router.get('/test-runs', async (req, res, next) => {
  try {
    const strategyId = typeof req.query.strategyId === 'string' ? req.query.strategyId : '';
    if (!strategyId) {
      return res.status(400).json({
        error: 'MISSING_STRATEGY',
        message: 'strategyId обязателен: тестовые периоды существуют в рамках одной стратегии.',
      });
    }
    if (!isKnownStrategyId(strategyId)) {
      return res.status(400).json({
        error: 'INVALID_STRATEGY',
        message: `strategyId must be one of: ${[...KNOWN_STRATEGY_IDS].join(', ')}`,
      });
    }
    const runs = await listStrategyTestRuns({ strategyId });
    res.json({
      strategyId,
      runs,
      statuses: [...TEST_RUN_STATUSES],
      source: 'server',
    });
  } catch (e) {
    next(e);
  }
});

/**
 * GET /api/signals/statistics — агрегаты по СОХРАНЁННОМУ жизненному циклу.
 *
 * Источник — таблица `signals` (PostgreSQL), не журнал браузера. Поэтому
 * статистика одинакова для всех пользователей и переживает рестарты.
 * «Опубликовано» и «совершилась сделка» считаются раздельно: сигнал без входа
 * не попадает в знаменатель win rate (подробнее в `definitions` ответа).
 *
 * Query: `strategyId`, `symbol`, `period` (all|24h|7d|30d|90d),
 * `testRunId` (UUID периода | 'none' = «до тестовых периодов»).
 *
 * TEST RUN: фильтр — РОВНО `signals.test_run_id = testRunId`, а не
 * `created_at >= started_at`: членство назначается при INSERT сигнала и не
 * пересчитывается. Поэтому сразу после старта нового периода его статистика —
 * честные нули (0 сигналов-членов), а не «нуль, потому что мы что-то стёрли».
 */
router.get('/statistics', async (req, res, next) => {
  try {
    if (getV34UpstreamUrl()) return res.status(503).json({ error: 'V34_STATISTICS_UNAVAILABLE', message: 'Статистика V3.4 недоступна: источник не предоставляет достоверные агрегаты и историю для этих определений.' });
    if (typeof req.query.strategyId === 'string' && req.query.strategyId) {
      if (!isKnownStrategyId(req.query.strategyId)) {
        return res.status(400).json({
          error: 'Unknown strategyId',
          knownStrategyIds: [...KNOWN_STRATEGY_IDS],
        });
      }
    }
    const period = req.query.period === undefined ? 'all' : String(req.query.period);
    if (!STATISTICS_PERIODS.includes(period)) {
      return res.status(400).json({ error: 'Unknown period', allowedPeriods: [...STATISTICS_PERIODS] });
    }
    // Тестовый период: UUID или спец-значение 'none'. Неверная форма — 400,
    // а не пустая статистика: «нет данных» и «неверный запрос» — разные ответы.
    const testRunId =
      typeof req.query.testRunId === 'string' && req.query.testRunId !== ''
        ? req.query.testRunId
        : undefined;
    if (testRunId !== undefined && testRunId !== TEST_RUN_NONE && !isTestRunIdShape(testRunId)) {
      return res.status(400).json({
        error: 'Invalid testRunId',
        message: "testRunId must be a test run UUID or 'none' (before test periods).",
      });
    }
    const symbol =
      typeof req.query.symbol === 'string' && req.query.symbol
        ? normalizeSymbolParam(req.query.symbol)
        : { ok: true, value: undefined };
    if (!symbol.ok) {
      return res.status(400).json({ error: 'Invalid symbol', reason: symbol.reason });
    }

    const stats = await getSignalStatistics({
      strategyId: typeof req.query.strategyId === 'string' ? req.query.strategyId : undefined,
      symbol: symbol.value,
      period,
      testRunId,
    });
    res.json(stats);
  } catch (e) {
    next(e);
  }
});

/**
 * GET /api/signals/monitor — состояние серверного монитора открытых сигналов.
 *
 * Нужен UI, чтобы отличить «сигналы отслеживаются» от «монитор не работает».
 * Эндпоинт только читает: сменить состояние монитора через него нельзя.
 */
router.get('/monitor', async (req, res, next) => {
  try {
    res.json(signalMonitorStatus());
  } catch (e) {
    next(e);
  }
});

/**
 * GET /api/signals/:id — один серверный сигнал по `signals.id`.
 *
 * Нужен deep-link'у: уведомление колокольчика открывает
 * `/signals?symbol=RUNE&signal=<id>`, а сигнал может быть за пределами первой
 * страницы ленты. Догрузка страниц «пока не найдётся» — неограниченное число
 * запросов; точечное чтение — один SELECT по первичному ключу.
 *
 * Отличия от ленты сознательные:
 *  • карантинные строки тоже возвращаются (`provenanceStatus` — как в БД):
 *    если пользователь открыл уведомление/ссылку, он обязан увидеть честный
 *    статус происхождения, а не «сигнал не найден»;
 *  • форма id проверяется до БД: 400 `INVALID_ID` (а не 500 от постгреса и не
 *    пустой ответ), 404 `SIGNAL_NOT_FOUND` — если строки нет;
 *  • ничего не вычисляется и не подставляется: тот же `SignalDto`, что в ленте.
 */
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const upstreamUrl = getV34UpstreamUrl();
    if (upstreamUrl) {
      if (!/^[A-Z0-9_-]{6,120}$/i.test(id)) return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid signal id' });
      try {
        const signal = await fetchV34SignalDetail(upstreamUrl, id);
        if (!signal) return res.status(404).json({ error: 'SIGNAL_NOT_FOUND', message: 'Signal not found' });
        return res.json({ signal: mapV34SignalToSiteRow(signal), source: 'v34-upstream' });
      } catch (err) {
        if (err instanceof V34UpstreamError) return res.status(err.statusCode).json({ error: err.code, message: err.message });
        throw err;
      }
    }
    if (!isSignalIdShape(id)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: "id must be a signal UUID (as returned in the 'signals' feed)",
      });
    }
    const signal = await getSignalWithProgressById(id);
    if (!signal) {
      return res.status(404).json({ error: 'SIGNAL_NOT_FOUND', message: 'Signal not found' });
    }
    res.json({ signal, source: 'server' });
  } catch (e) {
    next(e);
  }
});

export default router;
