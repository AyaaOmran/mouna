import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'node:crypto';
import { Redis } from 'ioredis';
import { normalizeChatbotIp } from './chatbot-ip.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const PREFIX = 'monat:{chatbot}';

type QuotaCode =
  'RATE_LIMITED_MINUTE' | 'RATE_LIMITED_DAY' | 'BUSY' | 'FLOOD_LIMITED';
export type ChatbotRemaining = { minute: number; day: number };
type Result =
  | { remaining: ChatbotRemaining }
  | { code: QuotaCode; retryAfterSeconds: number };
type Window = { key: string; limit: number; ttl: number; code: QuotaCode };

// Check every applicable window before charging any of them.
const ADMIT = `
for i, key in ipairs(KEYS) do
  local count = tonumber(redis.call('GET', key) or '0')
  if count >= tonumber(ARGV[2*i-1]) then
    return {i, redis.call('PTTL', key)}
  end
end
local remaining = {0, 0}
for i, key in ipairs(KEYS) do
  local count = redis.call('INCR', key)
  if count == 1 then redis.call('PEXPIRE', key, ARGV[2*i]) end
  remaining[i+2] = tonumber(ARGV[2*i-1]) - count
end
return remaining
`;

const LEASE = `
local time = redis.call('TIME')
local now = tonumber(time[1])*1000 + math.floor(tonumber(time[2])/1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
if not redis.call('ZSCORE', KEYS[1], ARGV[1]) and
    redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 0 end
redis.call('ZADD', KEYS[1], now+60000, ARGV[1])
redis.call('PEXPIRE', KEYS[1], 60000)
return 1
`;

@Injectable()
export class ChatbotLimits implements OnModuleDestroy {
  private readonly logger = new Logger(ChatbotLimits.name);
  private readonly redis?: Redis;
  private readonly secret: string | Buffer;
  private readonly local = new Map<
    string,
    { count: number; expires: number }
  >();
  private readonly sockets = new Map<string, Set<string>>();
  private warned = false;
  private readonly cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of this.local)
      if (entry.expires <= now) this.local.delete(key);
  }, MINUTE).unref();

  constructor(private readonly config: ConfigService) {
    const secret = config.get<string>('CHATBOT_IP_HASH_SECRET')?.trim();
    this.secret = secret || randomBytes(32);
    if (!secret)
      this.logger.warn(
        'CHATBOT_IP_HASH_SECRET is unset. Using an ephemeral IP hash secret.',
      );
    const url = config.get<string>('REDIS_URL');
    if (url) {
      this.redis = new Redis(url, {
        enableOfflineQueue: false,
        maxRetriesPerRequest: 0,
        connectTimeout: 1000,
        commandTimeout: 1000,
      });
      this.redis.on('error', () => this.warnFallback());
    }
  }

  hashIp(ip: string): string {
    return createHmac('sha256', this.secret)
      .update(normalizeChatbotIp(ip))
      .digest('hex');
  }

  countEvent(hash: string): Promise<Result> {
    return this.consume([
      {
        key: `${PREFIX}:ip:${hash}:events`,
        limit: this.config.get('CHATBOT_FLOOD_PER_MINUTE', 30),
        ttl: MINUTE,
        code: 'FLOOD_LIMITED',
      },
    ]);
  }

  admit(hash: string): Promise<Result> {
    const windows: Window[] = [
      {
        key: `${PREFIX}:ip:${hash}:minute`,
        limit: this.config.get('CHATBOT_RATE_LIMIT_PER_MINUTE', 10),
        ttl: MINUTE,
        code: 'RATE_LIMITED_MINUTE',
      },
      {
        key: `${PREFIX}:ip:${hash}:day`,
        limit: this.config.get('CHATBOT_RATE_LIMIT_PER_DAY', 50),
        ttl: DAY,
        code: 'RATE_LIMITED_DAY',
      },
      {
        key: `${PREFIX}:global:minute`,
        limit: this.config.get('CHATBOT_GLOBAL_PER_MINUTE', 15),
        ttl: MINUTE,
        code: 'BUSY',
      },
      {
        key: `${PREFIX}:global:day`,
        limit: this.config.get('CHATBOT_GLOBAL_PER_DAY', 0),
        ttl: DAY,
        code: 'BUSY',
      },
    ];
    return this.consume(windows.filter(({ limit }) => limit > 0));
  }

  async claimSocket(hash: string, id: string): Promise<boolean> {
    const limit = this.config.get('CHATBOT_MAX_SOCKETS_PER_IP', 5);
    const sockets = this.sockets.get(hash) ?? new Set<string>();
    if (!sockets.has(id) && sockets.size >= limit) return false;
    sockets.add(id);
    this.sockets.set(hash, sockets);
    try {
      if (!this.redis) return true;
      const admitted = await this.redis.eval(
        LEASE,
        1,
        `${PREFIX}:ip:${hash}:sockets`,
        id,
        limit,
      );
      if (admitted === 1) return true;
      this.releaseLocal(hash, id);
      return false;
    } catch {
      this.warnFallback();
      return true;
    }
  }

  async releaseSocket(hash: string, id: string): Promise<void> {
    this.releaseLocal(hash, id);
    try {
      await this.redis?.zrem(`${PREFIX}:ip:${hash}:sockets`, id);
    } catch {
      this.warnFallback();
    }
  }

  onModuleDestroy(): void {
    clearInterval(this.cleanup);
    this.redis?.disconnect();
  }

  private releaseLocal(hash: string, id: string): void {
    const sockets = this.sockets.get(hash);
    sockets?.delete(id);
    if (sockets?.size === 0) this.sockets.delete(hash);
  }

  private async consume(windows: Window[]): Promise<Result> {
    if (this.redis) {
      try {
        const [blocked, ttl, minute = 0, day = 0] = (await this.redis.eval(
          ADMIT,
          windows.length,
          ...windows.map(({ key }) => key),
          ...windows.flatMap(({ limit, ttl }) => [limit, ttl]),
        )) as number[];
        if (blocked)
          return {
            code: windows[blocked - 1].code,
            retryAfterSeconds: Math.max(1, Math.ceil(ttl / 1000)),
          };
        return { remaining: { minute, day } };
      } catch {
        this.warnFallback();
      }
    } else {
      this.warnFallback();
    }
    const now = Date.now();
    const entries = windows.map(({ key, ttl }) => {
      const current = this.local.get(key);
      return current && current.expires > now
        ? current
        : { count: 0, expires: now + ttl };
    });
    const blocked = windows.findIndex(
      ({ limit }, index) => entries[index].count >= limit,
    );
    if (blocked >= 0)
      return {
        code: windows[blocked].code,
        retryAfterSeconds: Math.ceil((entries[blocked].expires - now) / 1000),
      };
    if (
      this.local.size >= 50_000 &&
      windows.some(({ key }) => !this.local.has(key))
    ) {
      return { code: 'BUSY', retryAfterSeconds: 60 };
    }
    const counts = windows.map(({ key, limit }, index) => {
      const entry = entries[index];
      entry.count++;
      this.local.set(key, entry);
      return limit - entry.count;
    });
    return { remaining: { minute: counts[0] ?? 0, day: counts[1] ?? 0 } };
  }

  private warnFallback(): void {
    if (this.warned) return;
    this.warned = true;
    this.logger.warn(
      'Chatbot Redis unavailable. Using process-local limits while it is unavailable.',
    );
  }
}
