import { setTimeout as delay } from 'node:timers/promises';

export const MAX_OUTPUT_TOKENS = 1200;

export interface LlmSystemPrompt {
  instructions: string;
  knowledge: string;
}

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmProvider {
  stream(
    system: LlmSystemPrompt,
    messages: LlmMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string>;
}

export class LlmError extends Error {
  constructor(
    readonly status?: number,
    readonly invalidConfiguration = false,
    readonly retryAfterMs = 0,
  ) {
    super('LLM request failed');
  }
}

export async function* streamWithRetry(
  provider: LlmProvider,
  system: LlmSystemPrompt,
  messages: LlmMessage[],
  signal: AbortSignal,
): AsyncIterable<string> {
  let emitted = false;
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      for await (const text of provider.stream(system, messages, signal)) {
        signal.throwIfAborted();
        if (!text) continue;
        emitted = true;
        yield text;
      }
      return;
    } catch (error) {
      signal.throwIfAborted();
      if (
        attempt > 0 ||
        emitted ||
        !(error instanceof LlmError) ||
        (error.status !== 429 && (error.status ?? 0) < 500) ||
        error.retryAfterMs > 1500
      ) {
        throw error;
      }
      await delay(Math.max(400, error.retryAfterMs), undefined, { signal });
    }
  }
}
