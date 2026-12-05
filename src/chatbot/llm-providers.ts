import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import {
  LlmError,
  MAX_OUTPUT_TOKENS,
  type LlmMessage,
  type LlmProvider,
  type LlmSystemPrompt,
} from './llm-provider.js';

const ANTHROPIC_URL = 'https://api.anthropic.com';
const OPENAI_URL = 'https://api.openai.com/v1';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1';
const PROBE_TIMEOUT = 3000;
const SDK_OPTIONS = { maxRetries: 0, logLevel: 'off' } as const;

type ProviderOptions = { apiKey: string; model: string; baseURL: string };
type ConfiguredProvider = LlmProvider & {
  checkConfiguration?(): Promise<void>;
};

export class AnthropicProvider implements LlmProvider {
  private readonly client: Anthropic;

  constructor(private readonly options: ProviderOptions) {
    const { apiKey, baseURL } = options;
    this.client = new Anthropic({
      ...SDK_OPTIONS,
      apiKey,
      baseURL,
      authToken: null,
    });
  }

  async checkConfiguration(): Promise<void> {
    if (this.options.baseURL === ANTHROPIC_URL) {
      await this.client.models.retrieve(
        this.options.model,
        {},
        { timeout: PROBE_TIMEOUT },
      );
    }
  }

  async *stream(
    system: LlmSystemPrompt,
    messages: LlmMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string> {
    try {
      const stream = this.client.messages.stream(
        {
          model: this.options.model,
          messages,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: [
            { type: 'text', text: system.instructions },
            {
              type: 'text',
              text: system.knowledge,
              cache_control: { type: 'ephemeral' },
            },
          ],
        },
        { signal },
      );
      for await (const event of stream) {
        if (
          event.type === 'content_block_delta' &&
          event.delta.type === 'text_delta'
        ) {
          yield event.delta.text;
        }
      }
      await stream.finalMessage();
    } catch (error) {
      throw normalizeLlmError(error);
    }
  }
}

export class OpenAiCompatibleProvider implements LlmProvider {
  private readonly client: OpenAI;

  constructor(private readonly options: ProviderOptions) {
    const { apiKey, baseURL } = options;
    this.client = new OpenAI({
      ...SDK_OPTIONS,
      apiKey,
      baseURL,
      organization: null,
      project: null,
    });
  }

  async checkConfiguration(): Promise<void> {
    const { baseURL, model } = this.options;
    if (baseURL === OPENAI_URL) {
      await this.client.models.retrieve(model, { timeout: PROBE_TIMEOUT });
    }
    if (baseURL === OPENROUTER_URL) {
      const [key, catalog] = await Promise.all([
        this.client.get<{ data: { is_management_key?: boolean } }>('/key', {
          timeout: PROBE_TIMEOUT,
        }),
        this.client.get<{ data: { id: string; canonical_slug?: string }[] }>(
          '/models',
          {
            timeout: PROBE_TIMEOUT,
          },
        ),
      ]);
      const [baseModel] = model.split(':', 1);
      if (
        key.data.is_management_key ||
        !catalog.data.some(({ id, canonical_slug }) =>
          [id, canonical_slug].some(
            (slug) => slug === model || slug === baseModel,
          ),
        )
      ) {
        throw new LlmError(undefined, true);
      }
    }
  }

  async *stream(
    system: LlmSystemPrompt,
    messages: LlmMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string> {
    try {
      const stream = await this.client.chat.completions.create(
        {
          model: this.options.model,
          messages: [
            {
              role: 'system',
              content: `${system.instructions}\n\n${system.knowledge}`,
            },
            ...messages,
          ],
          stream: true,
          temperature: 0.2,
          max_tokens: MAX_OUTPUT_TOKENS,
        },
        { signal },
      );
      let finished = false;
      for await (const chunk of stream) {
        const choice = chunk.choices?.[0];
        const text = choice?.delta?.content;
        if (text) yield text;
        finished ||=
          choice?.finish_reason === 'stop' ||
          choice?.finish_reason === 'length';
      }
      if (!finished) throw new LlmError();
    } catch (error) {
      throw normalizeLlmError(error);
    }
  }
}

const nativeProviders = new Map<
  string,
  { baseURL: string; create: (options: ProviderOptions) => ConfiguredProvider }
>([
  [
    'anthropic',
    {
      baseURL: ANTHROPIC_URL,
      create: (options) => new AnthropicProvider(options),
    },
  ],
]);

const compatibleDefaults = new Map([
  ['openai', OPENAI_URL],
  ['openrouter', OPENROUTER_URL],
]);

type LlmSetup =
  | { name: string; model: string; provider: ConfiguredProvider }
  | { disabledReason: string };

export function createLlmProvider(settings: {
  name?: string;
  apiKey?: string;
  model?: string;
  baseURL?: string;
}): LlmSetup {
  const name = settings.name?.trim().toLowerCase();
  const apiKey = settings.apiKey?.trim();
  const model = settings.model?.trim();
  if (!name || !apiKey || !model) {
    return { disabledReason: 'set LLM_PROVIDER, LLM_API_KEY and LLM_MODEL' };
  }
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    return { disabledReason: 'invalid LLM_PROVIDER' };
  }
  if (!/^[!-~]+$/.test(apiKey)) {
    return { disabledReason: 'invalid LLM_API_KEY' };
  }
  if (/[\s\p{C}]/u.test(model)) {
    return { disabledReason: 'invalid LLM_MODEL' };
  }

  const native = nativeProviders.get(name);
  const base =
    settings.baseURL?.trim() || native?.baseURL || compatibleDefaults.get(name);
  if (!base) {
    return { disabledReason: 'custom LLM_PROVIDER requires LLM_BASE_URL' };
  }
  const url = URL.parse(base);
  if (
    !url ||
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return { disabledReason: 'invalid LLM_BASE_URL' };
  }

  const options = { apiKey, model, baseURL: url.href.replace(/\/+$/, '') };
  const provider = native
    ? native.create(options)
    : new OpenAiCompatibleProvider(options);
  return {
    name: name.includes(apiKey) ? '[redacted]' : name,
    model: model.includes(apiKey) ? '[redacted]' : model,
    provider,
  };
}

const anthropicStreamStatuses = new Map([
  ['authentication_error', 401],
  ['permission_error', 403],
  ['not_found_error', 404],
  ['rate_limit_error', 429],
  ['api_error', 500],
  ['overloaded_error', 529],
]);

export function normalizeLlmError(error: unknown): LlmError {
  if (error instanceof LlmError) return error;
  if (!(
    error instanceof OpenAI.APIError || error instanceof Anthropic.APIError
  )) {
    return new LlmError();
  }

  // OpenAI-compatible SSE errors can carry an HTTP status in the error code.
  const code = error instanceof OpenAI.APIError ? error.code : undefined;
  const streamStatus = Number(code);
  const status =
    error.status ??
    (error instanceof Anthropic.APIError && error.type
      ? anthropicStreamStatuses.get(error.type)
      : undefined) ??
    (Number.isInteger(streamStatus) && streamStatus >= 400 && streamStatus < 600
      ? streamStatus
      : undefined);
  const invalidConfiguration =
    status === 401 ||
    status === 404 ||
    code === 'invalid_api_key' ||
    code === 'model_not_found' ||
    code === 'invalid_model' ||
    (status === 400 && /not a valid model id/i.test(error.message));

  const retryAfter = error.headers?.get('retry-after');
  const seconds = Number(retryAfter);
  const retryAfterMs = retryAfter
    ? Number.isFinite(seconds)
      ? seconds * 1000
      : Date.parse(retryAfter) - Date.now()
    : Number(error.headers?.get('retry-after-ms'));
  return new LlmError(
    status,
    invalidConfiguration,
    code === 'insufficient_quota' ? Infinity : Math.max(0, retryAfterMs || 0),
  );
}
