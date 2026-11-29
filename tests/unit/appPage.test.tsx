import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppPage } from '@/pages/AppPage';

describe('/app — страница загрузки Android', () => {
  it('объясняет источник данных и не показывает несуществующую ссылку на APK', () => {
    render(
      <MemoryRouter>
        <AppPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Android-приложение CRYPTORA V3.4' })).toBeInTheDocument();
    expect(screen.getByText(/Мобильный клиент читает пары, сохранённые сигналы/)).toBeInTheDocument();
    expect(screen.getByText(/не запускает второй V3\.4-сканер/)).toBeInTheDocument();
    expect(screen.getByText(/com\.nub36\.cryptora\.v34/)).toBeInTheDocument();
    expect(screen.getByTestId('app-apk-pending')).toBeInTheDocument();
    expect(screen.getByTestId('app-download-disabled')).toBeDisabled();
    expect(screen.queryByRole('link', { name: /скачать apk/i })).not.toBeInTheDocument();
  });

  it('сообщает канонические пары, таймфреймы и проверочную подпись без обещания релиза', () => {
    render(
      <MemoryRouter>
        <AppPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/BTC\/USDT · ETH\/USDT · BNB\/USDT · SOL\/USDT · XRP\/USDT · DOGE\/USDT/)).toBeInTheDocument();
    expect(document.body.textContent).toContain('Исполнение — 1h, контекст — 4h');
    expect(screen.getByText(/не официальный Google Play релиз/)).toBeInTheDocument();
    expect(screen.getByText(/не обещает доходность/)).toBeInTheDocument();
  });
});
