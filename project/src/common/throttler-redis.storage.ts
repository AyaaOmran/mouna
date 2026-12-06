import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { ThrottlerStorage } from '@nestjs/throttler';

interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

interface RedisClient {
  incr(key: string): Promise<number>;
  pexpire(key: string, milliseconds: number): Promise<number | boolean>;
  pttl(key: string): Promise<number>;
  set(key: string, value: string, mode: 'PX', milliseconds: number): Promise<'OK' | null>;
  quit(): Promise<string>;
}

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage, OnModuleDestroy {
  private readonly redis: RedisClient;

  constructor(configService: ConfigService) {
    const redisUrl = configService.getOrThrow<string>('REDIS_URL');
    this.redis = new Redis(redisUrl);
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    _throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const blockedKey = `${key}:blocked`;
    const blockedPttl = await this.redis.pttl(blockedKey);

    if (blockedPttl > 0) {
      return {
        totalHits: limit + 1,
        timeToExpire: this.toSeconds(await this.redis.pttl(key)),
        isBlocked: true,
        timeToBlockExpire: this.toSeconds(blockedPttl),
      };
    }

    const totalHits = await this.redis.incr(key);
    if (totalHits === 1) {
      await this.redis.pexpire(key, ttl);
    }

    const timeToExpire = this.toSeconds(await this.redis.pttl(key));
    // Match ThrottlerStorageService: `limit` hits are allowed; the next one blocks.
    const isBlocked = totalHits > limit;

    if (isBlocked && blockDuration > 0) {
      await this.redis.set(blockedKey, '1', 'PX', blockDuration);
    }

    const blockPttl = isBlocked ? await this.redis.pttl(blockedKey) : 0;

    return {
      totalHits,
      timeToExpire,
      isBlocked,
      timeToBlockExpire: isBlocked ? this.toSeconds(blockPttl) : 0,
    };
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }

  private toSeconds(milliseconds: number): number {
    return milliseconds > 0 ? Math.ceil(milliseconds / 1000) : 0;
  }
}
