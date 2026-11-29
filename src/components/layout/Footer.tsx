import { SponsorSlot } from '@/components/ads/SponsorSlot';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useMarketData } from '@/context/MarketDataContext';
import { Collapsible } from '@/components/common/Collapsible';
import { localTimeZoneLabel } from '@/utils/timePresentation';

export const Footer: React.FC = () => {
  const { dataMode } = useMarketData();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  /**
   * The instant itself stays UTC internally; only the presentation is localized.
   * The zone label is read from the browser, never hardcoded to a fixed offset.
   */
  const localClock = new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(now);
  const zoneLabel = localTimeZoneLabel();
  const utcClock = now.toISOString().slice(11, 19);


  return (
    <footer className="terminal-footer mt-4 border-t px-4 py-3 font-sans text-xs">
      <div className="mx-auto max-w-[1920px] space-y-5">
        <SponsorSlot slot="footer-banner" />
        {/* Дисклеймер: компактный collapsible, по умолчанию свёрнут. Текст сохранён полностью. */}
        <Collapsible
          testId="footer-disclaimer"
          tone="warning"
          icon={<ShieldAlert className="h-4 w-4 shrink-0" />}
          label={
            <>
              Дисклеймер
              <span className="ml-2 hidden font-normal text-slate-400 sm:inline">
                CRYPTORA — аналитический терминал, не финансовая рекомендация.
              </span>
            </>
          }
        >
          <p className="ui-secondary text-[11px]">
            <strong className="text-amber-300">Отказ от ответственности (Этап 1-2):</strong>{' '}
            CRYPTORA не является биржей или брокером. Мы не принимаем клиентские средства, не управляем
            активами и не запрашиваем торговые ключи API. Все значения поступают из фактических источников
            и могут быть неполными или временно недоступными.
          </p>
        </Collapsible>

        {/* Footer Navigation & Columns */}
        <div className="grid grid-cols-2 gap-6 border-t border-white/[0.05] pt-4 text-xs md:grid-cols-4">
          <div>
            <div className="font-bold text-white font-sans tracking-wider mb-2 flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
              <span>CRYPTORA</span>
            </div>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              Crypto Market Intelligence Terminal. Профессиональная платформа наблюдения за рыночной структурой, открытым интересом, ставками фандинга и аномалиями.
            </p>
            <div className="mt-3 text-[11px] font-sans text-slate-400">
              «Рынок. Данные. Решения.»
            </div>
          </div>

          <div>
            <div className="font-semibold text-slate-200 mb-2 font-sans uppercase text-[11px]">
              Разделы терминала
            </div>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <Link to="/" className="hover:text-cyan-400 transition-colors">Обзор рынка</Link>
              </li>
              <li>
                <Link to="/market" className="hover:text-cyan-400 transition-colors">Таблица активов</Link>
              </li>
              <li>
                <Link to="/futures" className="hover:text-cyan-400 transition-colors">Деривативы и фьючерсы</Link>
              </li>
              <li>
                <Link to="/liquidations" className="hover:text-cyan-400 transition-colors">Аналитика ликвидаций</Link>
              </li>
              <li>
                <Link to="/app" className="font-semibold text-cyan-300 hover:text-cyan-200 transition-colors">Android-приложение V3.4</Link>
              </li>
            </ul>
          </div>

          <div>
            <div className="font-semibold text-slate-200 mb-2 font-sans uppercase text-[11px]">
              Инструменты и аналитика
            </div>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <Link to="/screener" className="hover:text-cyan-400 transition-colors">Крипто-скринер</Link>
              </li>
              <li>
                <Link to="/radar" className="hover:text-cyan-400 transition-colors">Рыночный радар</Link>
              </li>
              <li>
                <Link to="/heatmaps" className="hover:text-cyan-400 transition-colors">Тепловая карта рынка</Link>
              </li>
              <li>
                <Link to="/portfolio" className="hover:text-cyan-400 transition-colors">Портфельный риск & VaR</Link>
              </li>
            </ul>
          </div>

          <div>
            <div className="font-semibold text-slate-200 mb-2 font-sans uppercase text-[11px]">
              Архитектура и развитие
            </div>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <Link to="/strategies" className="hover:text-cyan-400 transition-colors">Лаборатория стратегий (превью)</Link>
              </li>
              <li>
                <Link to="/signals" className="hover:text-cyan-400 transition-colors">Аудит сетапов</Link>
              </li>
              <li>
                <Link to="/correlations" className="hover:text-cyan-400 transition-colors">Матрица корреляций</Link>
              </li>
              <li>
                <Link to="/onchain" className="hover:text-cyan-400 transition-colors">Он-чейн метрики</Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-4 border-t border-white/[0.05] flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-400 font-sans">
          <div>
            © 2026 CRYPTORA Terminal. Все права защищены. Версия v0.9.3.
          </div>
          <div className="mt-2 sm:mt-0 flex items-center space-x-3">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>{dataMode === 'live' ? (
              <>
                Слой данных: LIVE{' '}
                <span className="text-slate-500">(Binance, KuCoin)</span>
              </>
            ) : (
              'Слой данных: QA-датасет'
            )}</span>
            <span>•</span>
            <span data-qa="footer-clock" title={`Местное время браузера · ${utcClock} UTC`}>
              {zoneLabel} {localClock}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};
