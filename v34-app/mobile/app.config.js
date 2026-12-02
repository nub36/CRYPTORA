/**
 * Конфигурация Expo. По умолчанию используется production backend. Публичный
 * HTTPS override остаётся доступен для CI/staging через EXPO_PUBLIC_API_BASE_URL.
 * Release-сборка помечается CRYPTORA_RELEASE_BUILD=1 и отказывается от пустых,
 * локальных, Metro- и небезопасных адресов.
 *
 * Иконки/сплэш сознательно не заданы: в репозитории нет бинарных ассетов,
 * поэтому используется штатная иконка Expo. Заменить — положить файлы в
 * assets/ и добавить пути в android.adaptiveIcon / icon.
 */
const pkg = require('./package.json');
const PRODUCTION_API_BASE_URL = 'https://cryptonic.online';

function isPrivateIpv4(host) {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10
    || parts[0] === 127
    || parts[0] === 0
    || (parts[0] === 169 && parts[1] === 254)
    || (parts[0] === 192 && parts[1] === 168)
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31);
}

function resolveApiBaseUrl() {
  const configured = typeof process.env.EXPO_PUBLIC_API_BASE_URL === 'string'
    ? process.env.EXPO_PUBLIC_API_BASE_URL.trim()
    : '';
  const raw = configured || PRODUCTION_API_BASE_URL;
  const releaseBuild = process.env.CRYPTORA_RELEASE_BUILD === '1';
  if (!releaseBuild) return raw;

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Release APK requires a valid HTTPS backend origin');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const local = ['localhost', '127.0.0.1', '0.0.0.0', '10.0.2.2', '::1'].includes(host)
    || host.endsWith('.local')
    || host.includes('metro')
    || isPrivateIpv4(host);
  const placeholder = ['example.com', 'example.org', 'example.net', 'invalid', 'localdomain']
    .some((domain) => host === domain || host.endsWith(`.${domain}`))
    || ['your-domain', 'yourdomain', 'changeme', 'placeholder'].some((part) => host.includes(part));
  if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash
    || parsed.username || parsed.password || local || placeholder) {
    throw new Error('Release APK backend must be a public HTTPS origin, not localhost/Metro or a placeholder');
  }
  return parsed.origin;
}

module.exports = ({ config }) => ({

  ...config,
  name: 'CRYPTORA V3.4',
  slug: 'cryptora-v34',
  version: pkg.version,
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  backgroundColor: '#07090d',
  scheme: 'cryptora-v34',
  assetBundlePatterns: ['**/*'],
  android: {
    package: 'com.nub36.cryptora.v34',
    // versionCode увеличивается при каждом релизе: Android не даёт поставить
    // APK с тем же или меньшим кодом поверх предыдущего.
    versionCode: 2,
    blockedPermissions: [
      // Приложение не торгует и не читает устройство: лишние разрешения вырезаны.
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
    ],
  },
  extra: {
    // CI/staging может переопределить адрес публичным HTTPS origin; без override
    // release использует постоянный production backend, а не пустую строку.
    apiBaseUrl: resolveApiBaseUrl(),
    eas: {
      projectId: process.env.EAS_PROJECT_ID || undefined,
    },
  },
});
