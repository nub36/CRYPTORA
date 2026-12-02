import {
  apiBaseUrlError, checkApiBaseUrl, DEFAULT_APP_VERSION, PRODUCTION_API_BASE_URL,
  resolveApiBaseUrl, resolveAppVersion,
} from '../src/config';

const expoAppConfig = require('../app.config') as (input: { config: Record<string, unknown> }) => {
  extra: { apiBaseUrl: string };
};

describe('конфигурация сборки', () => {
  it('адрес из app.config.js имеет приоритет над переменной окружения', () => {
    expect(resolveApiBaseUrl(
      { extra: { apiBaseUrl: 'https://from-config.mydomain.fi' } },
      { EXPO_PUBLIC_API_BASE_URL: 'https://from-env.mydomain.fi' },
    )).toBe('https://from-config.mydomain.fi');
  });

  it('пустой extra не блокирует переменную окружения', () => {
    expect(resolveApiBaseUrl({ extra: { apiBaseUrl: '  ' } }, { EXPO_PUBLIC_API_BASE_URL: 'https://from-env.mydomain.fi' }))
      .toBe('https://from-env.mydomain.fi');
  });

  it('без override выбирается постоянный production HTTPS backend', () => {
    expect(PRODUCTION_API_BASE_URL).toBe('https://cryptonic.online');
    expect(resolveApiBaseUrl(null, {})).toBe(PRODUCTION_API_BASE_URL);
    expect(resolveApiBaseUrl({ extra: null }, { EXPO_PUBLIC_API_BASE_URL: '   ' })).toBe(PRODUCTION_API_BASE_URL);
    expect(resolveApiBaseUrl(undefined, {})).toBe(PRODUCTION_API_BASE_URL);
    expect(apiBaseUrlError(null, {})).toBeNull();
  });

  it('Expo release config rejects localhost, Metro, private hosts and HTTP overrides', () => {
    const previousUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
    const previousRelease = process.env.CRYPTORA_RELEASE_BUILD;
    try {
      process.env.CRYPTORA_RELEASE_BUILD = '1';
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
      expect(expoAppConfig({ config: {} }).extra.apiBaseUrl).toBe(PRODUCTION_API_BASE_URL);

      for (const badUrl of [
        'http://10.0.2.2:8081',
        'https://localhost:8081',
        'https://metro.internal',
        'https://192.168.1.5',
      ]) {
        process.env.EXPO_PUBLIC_API_BASE_URL = badUrl;
        expect(() => expoAppConfig({ config: {} })).toThrow(/public HTTPS origin|localhost\/Metro/);
      }

      process.env.EXPO_PUBLIC_API_BASE_URL = 'https://ci-api.cryptora.dev';
      expect(expoAppConfig({ config: {} }).extra.apiBaseUrl).toBe('https://ci-api.cryptora.dev');
    } finally {
      if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
      else process.env.EXPO_PUBLIC_API_BASE_URL = previousUrl;
      if (previousRelease === undefined) delete process.env.CRYPTORA_RELEASE_BUILD;
      else process.env.CRYPTORA_RELEASE_BUILD = previousRelease;
    }
  });

  it('заглушка signals.example.com не считается рабочим адресом', () => {
    expect(resolveApiBaseUrl(null, { EXPO_PUBLIC_API_BASE_URL: 'https://signals.example.com' })).toBe('');
    expect(apiBaseUrlError(null, { EXPO_PUBLIC_API_BASE_URL: 'https://signals.example.com' }))
      .toMatch(/заглушка/);
    expect(resolveApiBaseUrl({ extra: { apiBaseUrl: 'https://example.org' } }, {})).toBe('');
  });

  it('http разрешён только для локального эмулятора, путь и параметры — нет', () => {
    expect(resolveApiBaseUrl({ extra: { apiBaseUrl: 'https://signals.mydomain.fi' } }, {}))
      .toBe('https://signals.mydomain.fi');
    expect(resolveApiBaseUrl({ extra: { apiBaseUrl: 'https://signals.mydomain.fi/' } }, {}))
      .toBe('https://signals.mydomain.fi');
    expect(checkApiBaseUrl('http://10.0.2.2:8080')).toEqual({ url: 'http://10.0.2.2:8080', error: null });
    expect(checkApiBaseUrl('http://signals.mydomain.fi').url).toBe('');
    expect(checkApiBaseUrl('http://signals.mydomain.fi').error).toMatch(/HTTPS/);
    expect(checkApiBaseUrl('https://signals.mydomain.fi/api').url).toBe('');
    expect(checkApiBaseUrl('не-url').error).toMatch(/не является URL/);
    expect(checkApiBaseUrl('ftp://signals.mydomain.fi').error).toMatch(/схема/);
  });

  it('версия берётся из конфигурации Expo, иначе — из пакета', () => {
    expect(resolveAppVersion({ version: '1.2.3' })).toBe('1.2.3');
    expect(resolveAppVersion({ version: '' })).toBe(DEFAULT_APP_VERSION);
    expect(resolveAppVersion(undefined)).toBe(DEFAULT_APP_VERSION);
  });
});
