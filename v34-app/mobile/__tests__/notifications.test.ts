import { setupPushNotifications } from '../src/notifications';

describe('push основного backend CRYPTORA', () => {
  it('остаётся отключённым и не просит разрешение Android', async () => {
    const status = await setupPushNotifications();
    expect(status.status).toBe('disabled');
    expect(status.message).toContain('разрешение Android не запрашивалось');
    expect(status.message).toContain('токен устройства не отправлялся');
  });
});
