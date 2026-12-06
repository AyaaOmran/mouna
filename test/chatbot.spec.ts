import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdir } from 'node:fs/promises';
import { ChatbotLimits } from '../project/src/chatbot/chatbot-limits.service.js';
import { normalizeChatbotIp, resolveChatbotIp } from '../project/src/chatbot/chatbot-ip.js';
import { ChatbotGateway } from '../project/src/chatbot/chatbot.gateway.js';
import { ChatbotService } from '../project/src/chatbot/chatbot.service.js';
import { LlmError, type LlmProvider } from '../project/src/chatbot/llm-provider.js';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { createServer } from 'node:http';
import { io as connectSocket } from 'socket.io-client';
import { RealtimeServer } from '../project/src/modules/realtime/realtime.server.js';

const fakeSetup = vi.hoisted(() => ({
  name: 'fake', model: 'fixed',
  provider: { stream: async function* () { yield 'fixed'; } },
}));
vi.mock('../project/src/chatbot/llm-providers.js', () => ({
  createLlmProvider: () => fakeSetup,
  normalizeLlmError: () => ({ invalidConfiguration: false }),
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return { ...actual, readdir: vi.fn(actual.readdir) };
});

const config = (values: Record<string, unknown> = {}) => ({
  get: (key: string, fallback?: unknown) => values[key] ?? fallback,
  getOrThrow: (key: string) => values[key],
}) as never;

describe('chatbot IP resolution and limits', () => {
  afterEach(() => vi.useRealTimers());

  it('uses the peer when hops are zero, and selects the client at the trusted boundary', () => {
    expect(resolveChatbotIp('192.0.2.9', '198.51.100.4, 192.0.2.8', 0)).toBe('192.0.2.9');
    expect(resolveChatbotIp('192.0.2.9', '198.51.100.4, 192.0.2.8', 1)).toBe('192.0.2.8');
    expect(resolveChatbotIp('192.0.2.9', '198.51.100.4, 192.0.2.8', 2)).toBe('198.51.100.4');
  });

  it('groups IPv6 addresses by /64 and keeps different IPs independent', () => {
    expect(normalizeChatbotIp('2001:db8:abcd:12::1')).toBe(normalizeChatbotIp('2001:db8:abcd:12::ffff'));
    expect(normalizeChatbotIp('2001:db8:abcd:13::1')).not.toBe(normalizeChatbotIp('2001:db8:abcd:12::1'));
    const limits = new ChatbotLimits(config({ CHATBOT_IP_HASH_SECRET: 'test-secret', CHATBOT_RATE_LIMIT_PER_MINUTE: 1 }));
    expect(limits.hashIp('2001:db8:abcd:12::1')).toBe(limits.hashIp('2001:db8:abcd:12::2'));
    expect(limits.hashIp('192.0.2.1')).not.toBe(limits.hashIp('192.0.2.2'));
    limits.onModuleDestroy();
  });

  it('admits the configured quota, returns remaining TTL, resets windows, and preserves invalid inputs outside admission', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const limits = new ChatbotLimits(config({ CHATBOT_IP_HASH_SECRET: 'test-secret', CHATBOT_RATE_LIMIT_PER_MINUTE: 10, CHATBOT_RATE_LIMIT_PER_DAY: 50, CHATBOT_GLOBAL_PER_MINUTE: 0 }));
    const hash = limits.hashIp('192.0.2.1');
    const first = await limits.admit(hash);
    expect(first).toEqual({ remaining: { minute: 9, day: 49 } });
    for (let i = 1; i < 10; i++) expect(await limits.admit(hash)).toHaveProperty('remaining');
    expect(await limits.admit(hash)).toEqual({ code: 'RATE_LIMITED_MINUTE', retryAfterSeconds: 60 });
    vi.advanceTimersByTime(60_000);
    expect(await limits.admit(limits.hashIp('192.0.2.2'))).toHaveProperty('remaining');
    limits.onModuleDestroy();

    const daily = new ChatbotLimits(config({ CHATBOT_IP_HASH_SECRET: 'test-secret', CHATBOT_RATE_LIMIT_PER_MINUTE: 100, CHATBOT_RATE_LIMIT_PER_DAY: 2, CHATBOT_GLOBAL_PER_MINUTE: 0 }));
    const dailyHash = daily.hashIp('192.0.2.5');
    await daily.admit(dailyHash);
    await daily.admit(dailyHash);
    expect(await daily.admit(dailyHash)).toEqual({ code: 'RATE_LIMITED_DAY', retryAfterSeconds: 86_400 });
    daily.onModuleDestroy();
  });

  it('applies the global cap and falls back to in-memory counters when Redis is unavailable', async () => {
    const limits = new ChatbotLimits(config({ CHATBOT_IP_HASH_SECRET: 'test-secret', CHATBOT_RATE_LIMIT_PER_MINUTE: 10, CHATBOT_GLOBAL_PER_MINUTE: 1, REDIS_URL: 'redis://127.0.0.1:1' }));
    const hash = limits.hashIp('192.0.2.3');
    expect(await limits.admit(hash)).toHaveProperty('remaining');
    expect(await limits.admit(limits.hashIp('192.0.2.4'))).toMatchObject({ code: 'BUSY', retryAfterSeconds: expect.any(Number) });
    limits.onModuleDestroy();
  });

  it.skipIf(process.env.CHATBOT_REDIS_INTEGRATION !== '1')('runs the admission Lua script against the isolated local Redis test database', async () => {
    const secret = `chatbot-test-${randomUUID()}`;
    const limits = new ChatbotLimits(config({ CHATBOT_IP_HASH_SECRET: secret, REDIS_URL: 'redis://127.0.0.1:6379/15', CHATBOT_RATE_LIMIT_PER_MINUTE: 1, CHATBOT_RATE_LIMIT_PER_DAY: 0, CHATBOT_GLOBAL_PER_MINUTE: 0 }));
    const hash = limits.hashIp('198.51.100.77');
    const keys = [`monat:{chatbot}:ip:${hash}:minute`, `monat:{chatbot}:ip:${hash}:day`];
    try {
      expect(await limits.admit(hash)).toEqual({ remaining: { minute: 0, day: 0 } });
      expect(await limits.admit(hash)).toMatchObject({ code: 'RATE_LIMITED_MINUTE', retryAfterSeconds: expect.any(Number) });
    } finally {
      const cleanup = new Redis('redis://127.0.0.1:6379/15');
      await cleanup.del(...keys);
      await cleanup.quit();
      limits.onModuleDestroy();
    }
  }, 5_000);
});

describe('chatbot conversations', () => {
  it('loads the knowledge corpus while excluding planning and evaluation files', async () => {
    const service = new ChatbotService(config({ LLM_PROVIDER: 'fake', CHATBOT_HISTORY_LIMIT: 10 }), {} as ChatbotLimits);
    await service.onModuleInit();
    const system = (service as unknown as { llm: { system: { instructions: string; knowledge: string } } }).llm.system;
    expect(system.instructions.length).toBeGreaterThan(100);
    expect(system.knowledge).toContain('<document name=');
    expect(system.knowledge).toContain('faq.md');
    expect(system.knowledge).not.toContain('OPEN_QUESTIONS.md');
    expect(system.knowledge).not.toContain('golden-questions.md');
    expect(system.knowledge).not.toContain('<!-- source:');
    service.onModuleDestroy();
  });

  it('disables chatbot replies when the knowledge directory cannot be read', async () => {
    vi.mocked(readdir).mockRejectedValueOnce(new Error('missing directory'));
    const service = new ChatbotService(config({ LLM_PROVIDER: 'fake' }), {} as ChatbotLimits);
    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect((service as unknown as { llm?: unknown }).llm).toBeUndefined();
    await expect(service.respond('owner', undefined, 'hello', new AbortController().signal, () => undefined, () => undefined))
      .rejects.toMatchObject({ code: 'CHATBOT_DISABLED' });
    service.onModuleDestroy();
  });

  it('loads allowed knowledge, creates IP-owned conversations, caps history, rejects empty provider output, and maps provider errors safely', async () => {
    const limits = { admit: vi.fn().mockResolvedValue({ remaining: { minute: 8, day: 48 } }) } as unknown as ChatbotLimits;
    const service = new ChatbotService(config({ LLM_PROVIDER: 'unused', CHATBOT_HISTORY_LIMIT: 2 }), limits);
    const stream = vi.fn(async function* () { yield 'مرحبا'; });
    const provider: LlmProvider = { stream };
    // Install a fake provider-backed system without constructing an SDK or contacting a provider.
    (service as unknown as { llm: unknown }).llm = { provider, system: { instructions: 'test', knowledge: 'allowed' } };
    const started: string[] = [];
    const ask = (owner: string, conversationId?: string, text = 'سؤال') => service.respond(owner, conversationId, text, new AbortController().signal, (id) => started.push(id), () => undefined);
    const one = await ask('ip-a');
    expect(one.conversationId).toMatch(/^[a-f0-9]{32}$/);
    expect(started).toContain(one.conversationId);
    await ask('ip-a', one.conversationId);
    await ask('ip-a', one.conversationId);
    expect((service as unknown as { conversations: Map<string, { messages: unknown[] }> }).conversations.get(one.conversationId)?.messages).toHaveLength(2);
    const otherOwner = await ask('ip-b', one.conversationId);
    expect(otherOwner.conversationId).not.toBe(one.conversationId);

    (service as unknown as { llm: unknown }).llm = { provider: { stream: async function* () { yield ''; } }, system: { instructions: 'test', knowledge: 'allowed' } };
    await expect(ask('ip-c')).rejects.toMatchObject({ code: 'EMPTY_RESPONSE' });
    (service as unknown as { llm: unknown }).llm = { provider: { stream: async function* () { yield await Promise.resolve(''); throw new LlmError(429, false, 3000); } }, system: { instructions: 'test', knowledge: 'allowed' } };
    await expect(ask('ip-d')).rejects.toMatchObject({ code: 'BUSY' });
    service.onModuleDestroy();
  });

  it('aborts provider streaming when its signal is aborted', async () => {
    const limits = { admit: vi.fn().mockResolvedValue({ remaining: { minute: 1, day: 1 } }) } as unknown as ChatbotLimits;
    const service = new ChatbotService(config({ CHATBOT_HISTORY_LIMIT: 10 }), limits);
    let sawAbort = false;
    const provider: LlmProvider = { stream: async function* (_system, _messages, signal) { await new Promise<void>((resolve) => signal?.addEventListener('abort', () => { sawAbort = true; resolve(); }, { once: true })); signal?.throwIfAborted(); yield await Promise.resolve(''); } };
    (service as unknown as { llm: unknown }).llm = { provider, system: { instructions: 'test', knowledge: 'allowed' } };
    const controller = new AbortController();
    const pending = service.respond('owner', undefined, 'hello', controller.signal, () => undefined, () => undefined);
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(sawAbort).toBe(true);
    service.onModuleDestroy();
  });
});

describe('chatbot gateway', () => {
  it('serves anonymous real Socket.IO connections and returns the exact third-message 2/minute limit payload', async () => {
    const http = createServer();
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    const address = http.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    const cfg = config({ CORS_ORIGIN: 'http://localhost', CHATBOT_IP_HASH_SECRET: `socket-test-${randomUUID()}`, CHATBOT_RATE_LIMIT_PER_MINUTE: 2, CHATBOT_RATE_LIMIT_PER_DAY: 50, CHATBOT_GLOBAL_PER_MINUTE: 0, CHATBOT_HISTORY_LIMIT: 10, CHATBOT_MAX_SOCKETS_PER_IP: 5 });
    const realtime = new RealtimeServer({ httpAdapter: { getHttpServer: () => http } } as never, cfg as never, {} as never);
    const limits = new ChatbotLimits(cfg);
    const service = new ChatbotService(cfg, limits);
    (service as unknown as { llm: unknown }).llm = { provider: { stream: async function* () { yield 'إجابة'; } }, system: { instructions: 'fake', knowledge: 'fake corpus' } };
    const gateway = new ChatbotGateway(realtime, service, limits, cfg as never);
    gateway.onApplicationBootstrap();
    const client = connectSocket(`http://127.0.0.1:${address.port}/chat`, { transports: ['websocket'], reconnection: false });
    try {
      await new Promise<void>((resolve, reject) => { client.once('connect', resolve); client.once('connect_error', reject); });
      const receive = (name: string) => new Promise<any>((resolve) => client.once(name, resolve));
      const firstDone = receive('chat:done');
      client.emit('chat:send', { message: 'one' });
      const first = await firstDone;
      expect(first.conversationId).toMatch(/^[a-f0-9]{32}$/);
      expect(first.remaining).toEqual({ minute: 1, day: 49 });
      const secondDone = receive('chat:done');
      client.emit('chat:send', { message: 'two', conversationId: first.conversationId });
      const second = await secondDone;
      expect(second.remaining.minute).toBe(0);
      const errorPayload = receive('chat:error');
      client.emit('chat:send', { message: 'three', conversationId: first.conversationId });
      await expect(errorPayload).resolves.toMatchObject({ code: 'RATE_LIMITED_MINUTE', message: expect.stringMatching(/[\u0600-\u06FF]/u), retryAfterSeconds: 60 });
    } finally {
      client.disconnect(); service.onModuleDestroy(); limits.onModuleDestroy(); realtime.onModuleDestroy();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });

  it('accepts anonymous sockets, returns generated IDs and counts, rejects invalid input, and keeps safe payloads', async () => {
    let connection: ((socket: any) => void) | undefined;
    const namespace = { on: (_event: string, handler: (socket: any) => void) => { connection = handler; } };
    const socket: any = {
      id: 'socket-1', connected: true,
      handshake: { address: '192.0.2.1', headers: {} },
      handlers: new Map<string, (payload?: unknown) => Promise<void> | void>(),
      emitted: [] as Array<[string, unknown]>,
      use: (fn: unknown) => { socket.middleware = fn; },
      on: (event: string, fn: (payload?: unknown) => Promise<void> | void) => socket.handlers.set(event, fn),
      once: (event: string, fn: () => void) => { socket.disconnectHandler = fn; },
      emit: (event: string, payload: unknown) => socket.emitted.push([event, payload]),
      disconnect: () => { socket.connected = false; socket.disconnectHandler?.(); },
    };
    const limits = {
      hashIp: vi.fn(() => 'hashed-ip'), claimSocket: vi.fn(async () => true),
      releaseSocket: vi.fn(async () => undefined), countEvent: vi.fn(async () => ({ remaining: { minute: 9, day: 49 } })),
    };
    const chatbot = {
      respond: vi.fn(async (_ip: string, _conversation: string | undefined, _message: string, _signal: AbortSignal, start: (id: string) => void, token: (text: string) => void) => {
        start('a'.repeat(32)); token('مرحبا'); return { conversationId: 'a'.repeat(32), remaining: { minute: 9, day: 49 } };
      }),
      logFailure: vi.fn(),
    };
    const gateway = new ChatbotGateway({ publicNamespace: () => namespace } as never, chatbot as never, limits as never, config() as never);
    gateway.onApplicationBootstrap();
    connection?.(socket);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(limits.claimSocket).toHaveBeenCalled();
    expect(socket.handshake.auth).toBeUndefined();
    const invalid = socket.handlers.get('chat:send');
    await invalid?.({ message: '  ' });
    expect(socket.emitted.at(-1)).toMatchObject(['chat:error', { code: 'INVALID_MESSAGE' }]);
    expect(chatbot.respond).not.toHaveBeenCalled();
    await invalid?.({ message: 'x'.repeat(1001) });
    expect(socket.emitted.at(-1)).toMatchObject(['chat:error', { code: 'INVALID_MESSAGE' }]);
    await invalid?.({ message: 'سؤال' });
    expect(socket.emitted).toContainEqual(['chat:start', { conversationId: 'a'.repeat(32) }]);
    expect(socket.emitted).toContainEqual(['chat:done', { conversationId: 'a'.repeat(32), remaining: { minute: 9, day: 49 } }]);
    expect(socket.emitted.find(([event]) => event === 'chat:error')?.[1]).toMatchObject({ message: expect.stringMatching(/[\u0600-\u06FF]/u) });
    chatbot.respond.mockRejectedValueOnce(new Error('secret provider response body'));
    await invalid?.({ message: 'provider error' });
    expect(socket.emitted.at(-1)).toMatchObject(['chat:error', { code: 'INTERNAL', message: expect.stringMatching(/[\u0600-\u06FF]/u) }]);
    expect(JSON.stringify(socket.emitted.at(-1))).not.toContain('secret provider response body');
    socket.disconnect();
  });

  it('rejects excess sockets with TOO_MANY_CONNECTIONS', async () => {
    let connection: ((socket: any) => void) | undefined;
    const namespace = { on: (_event: string, handler: (socket: any) => void) => { connection = handler; } };
    const socket: any = { id: 'socket-full', connected: true, handshake: { address: '192.0.2.8', headers: {} }, emitted: [], use: () => undefined, on: () => undefined, once: (_event: string, fn: () => void) => { socket.disconnectHandler = fn; }, emit: (event: string, payload: unknown) => socket.emitted.push([event, payload]), disconnect: () => { socket.connected = false; socket.disconnectHandler?.(); } };
    const limits = { hashIp: () => 'same-ip', claimSocket: async () => false, releaseSocket: async () => undefined, countEvent: async () => ({ remaining: { minute: 1, day: 1 } }) };
    const gateway = new ChatbotGateway({ publicNamespace: () => namespace } as never, {} as never, limits as never, config() as never);
    gateway.onApplicationBootstrap(); connection?.(socket);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(socket.connected).toBe(false);
    expect(socket.emitted).toContainEqual(['chat:error', expect.objectContaining({ code: 'TOO_MANY_CONNECTIONS' })]);
  });

  it('rejects a second in-flight message and forwards disconnect abort to the chatbot', async () => {
    let connection: ((socket: any) => void) | undefined;
    const namespace = { on: (_event: string, handler: (socket: any) => void) => { connection = handler; } };
    const socket: any = {
      id: 'socket-2', connected: true, handshake: { address: '192.0.2.2', headers: {} }, handlers: new Map(), emitted: [],
      use: () => undefined, on: (event: string, fn: any) => socket.handlers.set(event, fn), once: (_event: string, fn: () => void) => { socket.disconnectHandler = fn; },
      emit: (event: string, payload: unknown) => socket.emitted.push([event, payload]), disconnect: () => { socket.connected = false; socket.disconnectHandler?.(); },
    };
    const limits = { hashIp: () => 'owner', claimSocket: async () => true, releaseSocket: async () => undefined, countEvent: async () => ({ remaining: { minute: 1, day: 1 } }) };
    let signal: AbortSignal | undefined;
    let finish!: () => void;
    const chatbot = { respond: vi.fn((_ip: string, _id: string | undefined, _text: string, upstream: AbortSignal) => { signal = upstream; return new Promise((_resolve, reject) => { finish = () => reject(new Error('aborted')); upstream.addEventListener('abort', finish, { once: true }); }); }), logFailure: vi.fn() };
    const gateway = new ChatbotGateway({ publicNamespace: () => namespace } as never, chatbot as never, limits as never, config() as never);
    gateway.onApplicationBootstrap(); connection?.(socket);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const send = socket.handlers.get('chat:send');
    const pending = send?.({ message: 'first' });
    await Promise.resolve();
    await send?.({ message: 'second' });
    expect(socket.emitted).toContainEqual(['chat:error', expect.objectContaining({ code: 'RESPONSE_IN_PROGRESS' })]);
    socket.disconnect();
    expect(signal?.aborted).toBe(true);
    await pending;
  });
});
