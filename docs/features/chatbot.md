# Customer chatbot

## Scope

The customer chatbot explains MONAT in Arabic using the sourced [knowledge corpus](../chatbot-knowledge/). It has no access to account, order, catalogue, inventory, or payment data. The assistant routes customers to the relevant site page for live values and to support when the corpus lacks an answer. The corpus gaps and evaluation prompts are excluded from the model context.

## Implementation

The system prompt asks for a direct answer in one or two short sentences. For procedures, it asks for the shortest path and brief steps when needed, including any prerequisite needed to complete the action. It omits greetings, headings, recaps, and offers of further help.

`ChatbotModule` registers the public `/chat` namespace on the existing Socket.IO transport. The protocol and React example are in the [socket contract](../chatbot-socket-contract.md) and [Arabic frontend handoff](../chatbot-frontend-handoff.md). No REST route, table, migration, background job, or permission key is required.

When configured, startup reads the corpus in filename order, strips source comments, and wraps each file in a document element. All providers receive the full corpus. Anthropic receives it in a separate ephemeral cache block. Startup logs the provider, model, knowledge characters and estimated tokens using two UTF-8 bytes per token. It warns when the instructions, knowledge and reply budget reach the 32,000-token reference context. Conversation history also uses context.

Replies stream with a 1200-token cap. OpenAI-compatible requests use Chat Completions with a temperature of 0.2. SDK retries are disabled. The chatbot retries once after a short, abortable delay on HTTP 429 or 5xx before any text has been streamed. It skips retries for known hard quota failures and when the provider asks for a delay longer than 1.5 seconds.

`CHATBOT_HISTORY_LIMIT` retains the last 10 messages by default. Each conversation expires after 30 minutes without a completed turn. The process retains up to 500 conversations and 10 per IP bucket by default. The server issues a random 128-bit ID and resumes history only for its original IP bucket. Expired, unknown and foreign IDs each start a new conversation.

## Security and configuration

The transport enforces `CORS_ORIGIN`. The gateway validates message length and shape, limits one reply per socket and per conversation, and aborts streaming on disconnect. Provider failures use Arabic client errors and server logs that omit message content and secrets.

Redis checks IP and global message limits in one operation before charging any window. Each window begins with its first accepted message. A separate event guard covers malformed messages. Redis socket leases expire after 60 seconds and renew every 20 seconds. During Redis outages counters and socket limits fall back to process-local state. The shared cap is consequently per process during an outage.

IP keys are HMAC-SHA256 hashes with IPv6 grouped by /64. Configure the same `CHATBOT_IP_HASH_SECRET` on all instances to preserve IP counters across restarts. At the default proxy depth of zero, chat uses the peer address. Set a positive depth only when the trusted edge appends the real peer to `X-Forwarded-For` and direct access to the application is blocked. Shared networks can share the same quota.

Set `LLM_PROVIDER`, `LLM_API_KEY`, and `LLM_MODEL` to enable replies. Set `LLM_BASE_URL` to override the default endpoint.

| Provider | Default base URL |
| --- | --- |
| `openrouter` | `https://openrouter.ai/api/v1` |
| `openai` | `https://api.openai.com/v1` |
| `anthropic` | `https://api.anthropic.com` |

An additional OpenAI-compatible provider can use its own lowercase name and a `LLM_BASE_URL` that serves Chat Completions. The selected model must support streaming, `temperature`, and `max_tokens` on the OpenAI-compatible route. For Anthropic, the base URL is the API root.

Invalid or missing configuration disables replies while the public socket stays available. Official endpoints get a startup metadata check without a generation request. If metadata is unavailable or the key lacks metadata permission, validation continues on the first chat request. Custom endpoints can implement Chat Completions without metadata routes, so upstream credential and model failures there are detected on use. Correct invalid settings and restart the API to re-enable replies.

If the knowledge directory is missing, empty, or unreadable, the chatbot logs the failure and remains disabled while the rest of the application continues starting.

See the [environment settings](../engineering/CONFIGURATION_AND_ENVIRONMENT.md#customer-chatbot) for limits and defaults. Include `docs/chatbot-knowledge/` next to `dist/` when deploying a compiled application. The configured provider receives the visitor message and retained conversation context.

## Verification

Implemented. See the [implementation progress](../planning/IMPLEMENTATION_PROGRESS.md) for automated checks and live smoke-test status.
