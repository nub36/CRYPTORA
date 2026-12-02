# Источник сигналов и статистики V3.4

При `V34_UPSTREAM_URL` сайт читает сигналы только через loopback HTTP API
standalone V3.4. Список и detail приводятся к DTO сайта; мобильный API сохраняет
свой существующий SignalView. Отсутствующее происхождение — UNKNOWN, не VERIFIED:
standalone `presentation.ts` в этом репозитории не предоставляет provenance.
Такие сигналы намеренно не попадают в колокольчик. Прогресс передаётся как есть;
статус INVALIDATED сам по себе в адаптере не преобразуется в stopHit.

У standalone API (`v34-app/server/src/api.ts`) нет HTTP endpoint статистики.
Его курсорная лента предоставляет текущие проекции, но не доказывает полноту
истории и не содержит членства в PostgreSQL test run или определения серверных
агрегатов. Поэтому `GET /api/signals/statistics` при включённом upstream
возвращает 503 `V34_STATISTICS_UNAVAILABLE` для любых фильтров и периодов.
PostgreSQL-агрегаты и SQLite при этом не читаются. Без upstream существующая
PostgreSQL статистика, её фильтры и определения не изменены.
