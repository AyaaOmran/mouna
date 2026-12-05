import { isIP } from 'node:net';

export function resolveChatbotIp(
  peer: string,
  forwarded: string | string[] | undefined,
  hops: number,
): string {
  if (!hops || !forwarded) return peer;
  const chain = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded)
    .split(',')
    .map((entry) => entry.trim());
  const client = chain[chain.length - hops];
  return client && isIP(client) ? client : peer;
}

export function normalizeChatbotIp(address: string): string {
  const ip = address.split('%', 1)[0];
  const family = isIP(ip);
  if (family === 4) return ip;
  if (family !== 6) return 'unknown';
  const canonical = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  if (canonical.startsWith('::ffff:')) {
    const [high, low] = canonical
      .slice(7)
      .split(':')
      .map((part) => parseInt(part, 16));
    return [high >> 8, high & 255, low >> 8, low & 255].join('.');
  }
  const [head, tail] = canonical.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const words =
    tail === undefined
      ? left
      : [
          ...left,
          ...Array<string>(8 - left.length - right.length).fill('0'),
          ...right,
        ];
  return `${words.slice(0, 4).join(':')}:0:0:0:0/64`;
}
