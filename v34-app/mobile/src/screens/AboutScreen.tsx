import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError, type ApiClient } from '../api/client';
import type { MetaResponse } from '../api/types';
import { Badge } from '../components/Badge';
import { ScreenState } from '../components/ScreenState';
import { formatUtc } from '../format';
import type { PushStatus } from '../notifications';
import { colors, radius, spacing } from '../theme';

export interface AboutScreenProps {
  api: ApiClient;
  apiBaseUrl: string;
  appVersion: string;
  pushStatus: PushStatus | null;
}

type State =
  | { phase: 'loading' }
  | { phase: 'ready'; meta: MetaResponse }
  | { phase: 'error'; message: string };

const PUSH_STATUS_LABELS: Record<PushStatus['status'], string> = {
  disabled: 'отключено',
};

const DATA_STATUS_LABELS: Record<MetaResponse['engine']['dataStatus'], string> = {
  fresh: 'последний скан актуален',
  stale: 'последний скан устарел',
  error: 'ошибка последнего скана',
  unknown: 'нет подтверждённого актуального скана',
};

export function AboutScreen({ api, apiBaseUrl, appVersion, pushStatus }: AboutScreenProps) {
  const [state, setState] = React.useState<State>({ phase: 'loading' });

  const load = React.useCallback(async () => {
    setState({ phase: 'loading' });
    try {
      setState({ phase: 'ready', meta: await api.getMeta() });
    } catch (e) {
      const message = e instanceof ApiError || e instanceof Error ? e.message : String(e);
      setState({ phase: 'error', message });
    }
  }, [api]);

  React.useEffect(() => { void load(); }, [load]);

  if (state.phase === 'loading') return <ScreenState mode="loading" title="Загружаем сведения о стратегии" />;
  if (state.phase === 'error') {
    return (
      <ScreenState
        mode="error"
        title="Сведения недоступны"
        message={`${state.message}. Приложение показывает только то, что сообщил основной backend CRYPTORA.`}
        actionLabel="Повторить"
        onAction={() => { void load(); }}
        testID="about-error"
      />
    );
  }

  const m = state.meta;
  const st = m.strategy;
  const scanner = m.engine;
  const devicePushStatus = pushStatus ? PUSH_STATUS_LABELS[pushStatus.status] : 'отключено в этой сборке';
  const scannerStatus = !scanner.enabled ? 'выключен' : scanner.status === 'ERROR' ? 'ошибка' : 'включён';

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.content} testID="about-ready">
      <View style={styles.hero}>
        <Text style={styles.title}>CRYPTORA · V{st.version}</Text>
        <Text style={styles.subtitle}>{st.nameRu}</Text>
        <Text style={styles.mono}>{st.id}</Text>
        <View style={styles.badgeRow}>
          <Badge label={st.badgeLabel || st.badge} tone="warn" />
          <Badge label={`API ${m.apiVersion}`} tone="neutral" />
          <Badge label={`сервер ${m.serverVersion}`} tone="neutral" />
        </View>
      </View>

      {st.badge === 'DERIVED_NO_BACKTEST' ? (
        <Text style={styles.warning}>
          V3.4 — производная от V3.3; отдельного бэктеста V3.4 нет. Метка статуса не означает проверенную доходность.
        </Text>
      ) : null}

      <Card title="Источник данных приложения">
        <Row label="Backend" value={apiBaseUrl} />
        <Row label="Источник сигналов" value="Основной CRYPTORA backend · PostgreSQL" />
        <Row label="Источник свечей" value={`${m.marketData.exchange} ${m.marketData.venue} · через серверный шлюз`} />
        <Row label="Доступ" value={m.marketData.readOnly ? 'только чтение' : 'проверьте конфигурацию'} />
        <Row label="Торговые ключи" value={m.marketData.apiKeysRequired ? 'требуются' : 'не используются'} />
        <Row label="Выставление ордеров" value={m.marketData.orderPlacement ? 'доступно' : 'не реализовано'} />
      </Card>

      <Card title="Каноническая конфигурация V3.4">
        <Row label="Пары сервера" value={m.universe.pairs.map((pair) => pair.symbol).join(', ') || 'сервер не сообщил пары'} />
        <Row label="Исполнение / контекст" value={`${st.timeframes.exec} / ${st.timeframes.context.join(', ') || 'нет'}`} />
        <Row label="Интервал сканера" value={`${scanner.scanIntervalSeconds} с`} />
        <Row label="Котировка" value={m.universe.quote} />
      </Card>

      <Card title="Состояние единственного серверного сканера">
        <Row label="Состояние" value={scannerStatus} />
        <Row label="Данные" value={DATA_STATUS_LABELS[scanner.dataStatus]} />
        <Row label="Последний скан" value={formatUtc(scanner.lastScanAt)} />
        <Row label="Последний сигнал" value={formatUtc(scanner.lastSignalAt)} />
        {scanner.staleReason ? <Row label="Примечание" value={scanner.staleReason} /> : null}
        {scanner.hasError ? <Text style={styles.hint}>Подробности ошибки не передаются мобильному клиенту.</Text> : null}
        <Text style={styles.hint}>
          Приложение читает сигналы основного CRYPTORA backend. Второй независимый V3.4 scanner на телефоне или отдельном сервисе не запускается.
        </Text>
      </Card>

      <Card title="Push-уведомления">
        <Row label="На устройстве" value={devicePushStatus} />
        <Row label="На сервере" value={m.push.configured ? 'настроены' : 'отключены'} />
        <Row label="Причина" value={m.push.reason ?? 'Push не настроены'} />
        <Text style={styles.hint}>
          Приложение не запрашивает разрешение Android и не отправляет токен устройства: FCM-интеграция основного backend не включена.
        </Text>
      </Card>

      <Card title="Версии">
        <Row label="Версия сервера" value={m.serverVersion} />
        <Row label="Минимальная версия приложения" value={m.minAppVersion} />
        <Row label="Версия приложения" value={appVersion} />
        <Row label="Время сервера" value={formatUtc(m.serverTime)} />
      </Card>

      <Text style={styles.footer}>{m.disclaimer}</Text>
      <Text style={styles.footer}>
        Приложение отображает только серверные уровни, статусы и события. Оно не считает стратегию на телефоне, не исполняет сделки и не подключается к торговому счёту.
      </Text>
    </ScrollView>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <View style={styles.cardBody}>{children}</View>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={4}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  hero: { gap: spacing.xs },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  subtitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
  mono: { color: colors.muted, fontSize: 11 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  warning: {
    color: colors.warnText,
    backgroundColor: colors.warnBg,
    borderColor: colors.warnBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: 12,
    lineHeight: 18,
  },
  card: { gap: spacing.sm },
  cardTitle: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  cardBody: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
  rowLabel: { color: colors.muted, fontSize: 13, flexShrink: 1, maxWidth: '42%' },
  rowValue: { color: colors.text, fontSize: 13, fontWeight: '600', textAlign: 'right', flexShrink: 1 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  footer: { color: colors.muted, fontSize: 11, lineHeight: 16 },
});
