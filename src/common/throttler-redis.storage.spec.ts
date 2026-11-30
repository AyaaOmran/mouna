import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { RedisThrottlerStorage } from './throttler-redis.storage.js';

class FakeRedis {
  readonly values = new Map<string, number>();
  readonly expirations = new Map<string, number>();
  readonly incr = vi.fn(async (key: string) => {
    const value = (this.values.get(key) ?? 0) + 1;
    this.values.set(key, value);
    return value;
  });
  readonly pexpire = vi.fn(async (key: string, milliseconds: number) => {
    this.expirations.set(key, milliseconds);
    return true;
  });
  readonly pttl = vi.fn(async (key: string) => this.expirations.get(key) ?? 0);
  readonly set = vi.fn(async (key: string, _value: string, _mode: 'PX', milliseconds: number) => {
    this.expirations.set(key, milliseconds);
    return 'OK' as const;
  });
  readonly quit = vi.fn(async () => 'OK');
}

describe('RedisThrottlerStorage', () => {
  it('increments atomically and sets expiry only for a new hit key', async () => {
    const storage = new RedisThrottlerStorage({
      getOrThrow: vi.fn(() => 'redis://localhost:6379'),
    } as unknown as ConfigService);
    const redis = new FakeRedis();
    Object.defineProperty(storage, 'redis', { value: redis });

    const first = await storage.increment('phone:+963900000000', 600_000, 5, 600_000, 'auth');
    const second = await storage.increment('phone:+963900000000', 600_000, 5, 600_000, 'auth');

    expect(first).toMatchObject({
      totalHits: 1,
      timeToExpire: 600,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(second.totalHits).toBe(2);
    expect(redis.incr).toHaveBeenCalledTimes(2);
    expect(redis.pexpire).toHaveBeenCalledTimes(1);
    expect(redis.pexpire).toHaveBeenCalledWith('phone:+963900000000', 600_000);
  });

  it('blocks after the limit and honours blockDuration', async () => {
    const storage = new RedisThrottlerStorage({
      getOrThrow: vi.fn(() => 'redis://localhost:6379'),
    } as unknown as ConfigService);
    const redis = new FakeRedis();
    Object.defineProperty(storage, 'redis', { value: redis });

    let result = await storage.increment('ip:127.0.0.1', 600_000, 5, 600_000, 'auth');
    for (let index = 1; index < 5; index += 1) {
      result = await storage.increment('ip:127.0.0.1', 600_000, 5, 600_000, 'auth');
    }

    expect(result.totalHits).toBe(5);
    expect(result.isBlocked).toBe(false);
    expect(redis.set).not.toHaveBeenCalled();

    const blocked = await storage.increment('ip:127.0.0.1', 600_000, 5, 600_000, 'auth');
    expect(blocked.totalHits).toBe(6);
    expect(blocked.isBlocked).toBe(true);
    expect(redis.set).toHaveBeenCalledWith('ip:127.0.0.1:blocked', '1', 'PX', 600_000);

    const stillBlocked = await storage.increment('ip:127.0.0.1', 600_000, 5, 600_000, 'auth');
    expect(stillBlocked.isBlocked).toBe(true);
    expect(stillBlocked.timeToBlockExpire).toBe(600);
    expect(redis.incr).toHaveBeenCalledTimes(6);
  });
});
