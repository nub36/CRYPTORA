import { fireEvent, render, screen } from '@testing-library/react-native';
import App from '../App';
import { makeCandles, makeList, makeMeta, makeSignal } from './support/fixtures';

/**
 * Интеграционный тест корневого компонента: приложение берёт адрес сервера из
 * конфигурации сборки, рисует ленту и переключает вкладки. Сеть подменена —
 * реального сервера и реального Firebase в тестах нет.
 */
function installFetchMock() {
  const signal = makeSignal();
  const calls: string[] = [];
  const fetchMock = jest.fn(async (url: string) => {
    calls.push(String(url));
    const u = String(url);
    if (u.includes('/api/v1/signals/')) {
      return { ok: true, status: 200, json: async () => ({ signal }) } as unknown as Response;
    }
    if (u.includes('/api/v1/signals')) {
      return { ok: true, status: 200, json: async () => makeList([signal]) } as unknown as Response;
    }
    if (u.includes('/api/v1/candles')) {
      return { ok: true, status: 200, json: async () => makeCandles() } as unknown as Response;
    }
    if (u.includes('/api/v1/meta')) {
      return { ok: true, status: 200, json: async () => makeMeta() } as unknown as Response;
    }
    return { ok: false, status: 404, json: async () => ({ error: 'not_found' }) } as unknown as Response;
  });
  const original = global.fetch;
  // @ts-expect-error — подмена глобального fetch только внутри теста
  global.fetch = fetchMock;
  return { calls, restore: () => { global.fetch = original; } };
}

describe('корневое приложение', () => {
  let restore: () => void;
  let calls: string[];
  beforeEach(() => {
    const installed = installFetchMock();
    calls = installed.calls;
    restore = installed.restore;
  });
  afterEach(() => { restore(); jest.clearAllMocks(); });

  it('открывает пары, ленту, деталь и вкладку «О приложении»', async () => {
    await render(<App />);
    // Приложение открывается на парах V3.4 — с графиком выбранной пары.
    await screen.findByTestId('market-flatlist');
    expect(screen.getByText('Пары V3.4')).toBeTruthy();
    expect(await screen.findByTestId('market-candles')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('tab-signals'));
    await screen.findByTestId('list-ready');

    await fireEvent.press(screen.getByTestId(`signal-card-${makeSignal().id}`));
    await screen.findByTestId('detail-ready');
    expect(screen.getByText('Сигнал опубликован')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Назад к списку'));
    await screen.findByTestId('list-ready');

    await fireEvent.press(screen.getByTestId('tab-about'));
    await screen.findByTestId('about-ready');
    expect(screen.getByText(/CRYPTORA · V/)).toBeTruthy();
    expect(screen.getByText(/Binance/)).toBeTruthy();
  });

  it('push остаётся выключенным и приложение не обращается к endpoint регистрации устройства', async () => {
    await render(<App />);
    await screen.findByTestId('market-flatlist');
    await fireEvent.press(screen.getByTestId('tab-about'));
    await screen.findByTestId('about-ready');

    expect(screen.getByText('отключено')).toBeTruthy();
    expect(screen.getByText(/не запрашивает разрешение Android и не отправляет токен устройства/)).toBeTruthy();
    expect(calls.some((url) => url.includes('/api/v1/devices'))).toBe(false);
  });
});
