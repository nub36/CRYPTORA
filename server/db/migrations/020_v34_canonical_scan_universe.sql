-- ============================================================================
-- 020: Pin the primary CRYPTORA V3.4 scanner to its canonical six-pair universe
-- ============================================================================
-- Source of truth: V3.4's defaultSymbols in server/services/strategyCatalog.js
-- and V34_SYMBOLS in v34-app/packages/v34-core/src/config.ts. Both resolve to:
-- BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT, XRPUSDT, DOGEUSDT.
--
-- The primary CRYPTORA backend remains the ONLY live V3.4 scanner. The Android
-- client reads its persisted signals and public candles; it does not scan.
--
-- This migration changes only the V3.4 symbol override when it is NULL. It does
-- NOT enable the strategy, change any strategy math/timeframe/lifecycle rule,
-- rewrite/delete signals, or overwrite an explicit non-NULL operator setting.
-- V3.4 remains disabled after a fresh install, as seeded by migration 014.
-- ============================================================================

UPDATE strategy_settings
   SET symbols = '["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT"]'::jsonb
 WHERE strategy_id = 'V3_4_HTF_ZONE_MITIGATION_QUALITY'
   AND symbols IS NULL;
