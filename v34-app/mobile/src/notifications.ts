/**
 * Push намеренно отключён в интеграции с основным backend CRYPTORA.
 *
 * Приложение не запрашивает Android-разрешение, не загружает Firebase-модуль
 * и не передаёт токены устройства: у основного backend нет FCM API.
 */
export type PushStatus = {
  status: 'disabled';
  message: string;
};

export async function setupPushNotifications(): Promise<PushStatus> {
  return {
    status: 'disabled',
    message: 'Push отключены; разрешение Android не запрашивалось, токен устройства не отправлялся.',
  };
}
