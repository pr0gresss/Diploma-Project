import { HealthController } from './health.controller.js';
import type { Pool } from 'pg';

describe('Database readiness', () => {
  it('returns readiness after a database query', async () => {
    const query = vi.fn().mockResolvedValue([{ value: 1 }]);
    const controller = new HealthController({
      query: query,
    } as unknown as Pool);
    await expect(controller.check()).resolves.toEqual({ status: 'ok' });
    expect(query).toHaveBeenCalledOnce();
  });
  it('sanitizes failure', async () => {
    const controller = new HealthController({
      query: vi.fn().mockRejectedValue(new Error('private database details')),
    } as unknown as Pool);
    await expect(controller.check()).rejects.toMatchObject({
      response: { status: 'unavailable' },
    });
  });
  it('bounds response time for an unresponsive database', async () => {
    vi.useFakeTimers();
    try {
      const controller = new HealthController({
        query: vi.fn(() => new Promise(() => {})),
      } as unknown as Pool);
      const check = expect(controller.check()).rejects.toMatchObject({
        response: { status: 'unavailable' },
      });
      await vi.advanceTimersByTimeAsync(3000);
      await check;
    } finally {
      vi.useRealTimers();
    }
  });
});
