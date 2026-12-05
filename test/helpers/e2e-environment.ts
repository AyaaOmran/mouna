import net from 'node:net';
import { describe } from 'vitest';

function portOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (open: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(400);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

export async function redisAcceptsConnections(): Promise<boolean> {
  const url = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
  const port = Number(url.port || 6379);
  const hosts = url.hostname === 'localhost' ? ['127.0.0.1', '::1'] : [url.hostname];
  for (const host of hosts) {
    if (await portOpen(host, port)) return true;
  }
  return false;
}

export async function getE2eDescribe(
  databaseConfigured: boolean,
  options: { requiresRedis?: boolean; suiteName: string },
) {
  if (process.env.MONAT_REQUIRE_DB === '1' && !databaseConfigured) {
    throw new Error(`${options.suiteName} requires a configured _test database`);
  }

  if (options.requiresRedis && !(await redisAcceptsConnections())) {
    if (process.env.MONAT_REQUIRE_DB === '1') {
      throw new Error(`${options.suiteName} requires Redis at ${process.env.REDIS_URL ?? 'redis://127.0.0.1:6379'}`);
    }
    return describe.skip;
  }

  return databaseConfigured ? describe : describe.skip;
}
