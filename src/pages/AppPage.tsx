import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, LockKeyhole, Server, ShieldCheck, Smartphone, type LucideIcon } from 'lucide-react';
import { TerminalSection } from '@/components/layout/TerminalSection';

const CANONICAL_DEFAULT_PAIRS = 'BTC/USDT · ETH/USDT · BNB/USDT · SOL/USDT · XRP/USDT · DOGE/USDT';

/**
 * Страница загрузки приложения. Ссылка на APK появится только после сборки и
 * проверки standalone-артефакта для фактически доступного HTTPS backend.
 */
export const AppPage: React.FC = () => (
  <div className="route-shell mx-auto max-w-[1440px] space-y-4 px-3 py-3 sm:px-4" data-route="app-download">
    <TerminalSection label="CRYPTORA MOBILE" title="Android-приложение CRYPTORA V3.4" meta="только чтение · серверные данные" className="app-download">
      <div className="relative overflow-hidden rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-cyan-950/35 via-surface to-blue-950/25 p-4 shadow-panel sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-cyan-200">
                <Smartphone className="h-3.5 w-3.5" /> Android
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] text-slate-300">
                <LockKeyhole className="h-3.5 w-3.5 text-emerald-300" /> Без торговых операций
              </span>
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Сигналы и график — из одного backend</h2>
              <p className="max-w-3xl text-sm leading-6 text-slate-300 sm:text-base">
                Мобильный клиент читает пары, сохранённые сигналы и свечи основного backend CRYPTORA.
                Он не запускает второй V3.4-сканер, не пересчитывает уровни на телефоне и не подключается к торговому счёту.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/signals" className="inline-flex min-h-10 items-center rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-4 py-2 text-sm font-semibold text-cyan-100 transition-colors hover:bg-cyan-400/15">
                Открыть сигналы на сайте
              </Link>
              <Link to="/strategies" className="inline-flex min-h-10 items-center rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.08]">
                Статус стратегий
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-amber-300/20 bg-amber-950/20 p-4" data-testid="app-apk-pending">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div className="space-y-2">
                <h3 className="font-semibold text-amber-100">APK пока не опубликован</h3>
                <p className="text-xs leading-5 text-amber-50/75 sm:text-sm">
                  Сначала нужно фактически подтвердить HTTPS URL основного backend CRYPTORA и его read-only API. До этого APK не собирается с предполагаемым адресом и ссылка на несуществующий файл не показывается.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled
              aria-disabled="true"
              data-testid="app-download-disabled"
              className="mt-4 inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-slate-500"
            >
              APK станет доступен после проверки
            </button>
            <p className="mt-2 text-[11px] leading-4 text-slate-500">
              Здесь появятся постоянная ссылка и факты именно проверенного файла: версия, размер, SHA-256 и подпись.
            </p>
          </div>
        </div>
      </div>
    </TerminalSection>

    <div className="grid gap-4 lg:grid-cols-2">
      <TerminalSection label="API / ДАННЫЕ" title="Один источник V3.4" meta="read-only">
        <div className="space-y-3 rounded-xl border border-white/[0.08] bg-surface p-4">
          <Feature icon={Server} title="Основной backend CRYPTORA">
            Сигналы читаются из основного PostgreSQL; пары и ограничения сообщает сервер. Исторические данные недоступной старой инфраструктуры не переносятся и не обещаются.
          </Feature>
          <Feature icon={ShieldCheck} title="Без локальной генерации сигналов">
            Приложение показывает только сохранённые серверные сигналы, факты lifecycle и реальные свечи через read-only API. Если записей нет — список остаётся пустым.
          </Feature>
          <div className="border-t border-white/[0.06] pt-3 text-xs leading-5 text-slate-400">
            Канонический список V3.4 по умолчанию: <span className="font-mono text-slate-300">{CANONICAL_DEFAULT_PAIRS}</span>.
            Исполнение — <span className="font-mono text-slate-300">1h</span>, контекст — <span className="font-mono text-slate-300">4h</span>.
            Фактическую конфигурацию после запуска сообщит backend.
          </div>
        </div>
      </TerminalSection>

      <TerminalSection label="АРТЕФАКТ ANDROID" title="Проверяемая сборка" meta="до публикации">
        <div className="space-y-3 rounded-xl border border-white/[0.08] bg-surface p-4" data-testid="app-release-facts">
          <dl className="space-y-3">
            <Fact label="Package ID" value="com.nub36.cryptora.v34" mono />
            <Fact label="Версия / размер / SHA-256" value="Не опубликованы: APK ещё не собран и не проверен" />
            <Fact label="Подпись будущей CI-сборки" value="Проверочная подпись debug-keystore; не официальный Google Play релиз" />
          </dl>
          <div className="border-t border-white/[0.06] pt-3 text-xs leading-5 text-slate-400">
            Публикация будет разрешена после успешной сборки с реальным HTTPS URL, проверки встроенного JS bundle, фактов APK и запуска на Android emulator без Metro. Истекающий CI artifact не будет единственной постоянной ссылкой.
          </div>
        </div>
      </TerminalSection>
    </div>

    <p className="px-1 text-[11px] leading-5 text-slate-500">
      V3.4 обозначена в каталоге backend как производная от V3.3 без отдельного бэктеста. Страница загрузки не обещает доходность, активность сканера или наличие новых сигналов.
    </p>
  </div>
);

function Feature({ icon: Icon, title, children }: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
        <p className="text-xs leading-5 text-slate-400">{children}</p>
      </div>
    </div>
  );
}

function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid gap-1 border-b border-white/[0.05] pb-2 last:border-0 last:pb-0 sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] sm:gap-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`break-words text-xs text-slate-200 ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}
