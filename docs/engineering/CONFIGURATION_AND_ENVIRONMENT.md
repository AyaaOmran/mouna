# Configuration and environment

Validate environment variables at startup with the existing Joi schema. Extend that schema when a feature needs a variable. Fail startup when a required value is missing.

## Required in every environment

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | Default 3000 |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | PostgreSQL |
| `REDIS_URL` | BullMQ and throttler |
| `JWT_ACCESS_SECRET` | Access token signing |
| `CORS_ORIGIN` | Comma-separated allowlist |
| `STORE_TIMEZONE` | IANA timezone for catalog season dates; defaults to `Asia/Damascus` |

## Customer chatbot

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` | `openrouter`, `openai`, `anthropic`, or a custom OpenAI-compatible name with a base URL. |
| `LLM_API_KEY` | Server-side secret for the selected provider. |
| `LLM_MODEL` | Model ID for the selected provider. |
| `LLM_BASE_URL` | Optional HTTP(S) API root override. Required for a custom provider name. |
| `CHATBOT_HISTORY_LIMIT` | Maximum retained messages per conversation. Default 10, range 1–50. |
| `CHATBOT_RATE_LIMIT_PER_MINUTE` | Accepted messages per IP in 60 seconds. Default 10. |
| `CHATBOT_RATE_LIMIT_PER_DAY` | Accepted messages per IP in 24 hours. Default 50. |
| `CHATBOT_GLOBAL_PER_MINUTE` | Accepted messages across all visitors in 60 seconds. Default 15. |
| `CHATBOT_GLOBAL_PER_DAY` | Accepted messages across all visitors in 24 hours. Default 0, disabled. |
| `CHATBOT_FLOOD_PER_MINUTE` | All incoming chat socket events per IP in 60 seconds. Default 30. |
| `CHATBOT_MAX_SOCKETS_PER_IP` | Concurrent sockets per IP. Default 5. |
| `CHATBOT_MAX_CONVERSATIONS_PER_IP` | Active conversations per IP and API process. Default 10. |
| `CHATBOT_TRUST_PROXY_HOPS` | Trusted hops from the peer toward the client. Default 0, use the socket peer. |
| `CHATBOT_IP_HASH_SECRET` | HMAC secret. Empty generates an ephemeral secret. Share one random secret across instances. |
| `CORS_ORIGIN` | Existing comma-separated allowlist. Include the React app's origin. |

Set `LLM_PROVIDER`, `LLM_API_KEY`, and `LLM_MODEL` to enable replies. Ship `docs/chatbot-knowledge/` beside `dist/`. The application logs the configured provider, model and knowledge size on startup. See the [chatbot feature](../features/chatbot.md) for defaults and validation behavior.

## Database variables

| Variable | Purpose |
|---|---|
| `DB_SSL` | `true` enables TLS. Off by default; required in production |
| `DB_SSL_REJECT_UNAUTHORIZED` | Defaults to `true`. Turning it off requires an explicit exception |
| `DB_SSL_CA` | Optional path to a CA certificate file read by `database.config.ts` |
| `DB_POOL_MAX` | Maximum pool connections. Default 10 |
| `DB_POOL_IDLE_TIMEOUT_MS` | Idle connection timeout. Default 30000 |
| `DB_CONNECTION_TIMEOUT_MS` | Connection acquisition timeout. Default 10000 |

- `src/database/database.config.ts` is the single source of truth for all of these. `AppModule`, the CLI DataSource, and migration tests all call it. There is no second `DATABASE_URL` path.
- Joi validates the variables before the pool opens. A missing or invalid value exits non-zero; there is no localhost fallback.
- `NODE_ENV=production` requires `DB_SSL=true` and refuses a `_test` database name.
- The migration deployment job uses a dedicated role with schema privileges. The runtime application role does not need `CREATE` or `ALTER`.
- Test runs require `NODE_ENV=test` and `DB_DATABASE` ending in `_test`. The shared config fails otherwise, before any connection is attempted.
- Secrets come from the environment or the deployment secret store, never the repository. `.env.example` and `.env.test.example` contain no real secrets.

## Required before production OTP or payments

| Variable | Purpose |
|---|---|
| `SMS_PROVIDER` | Adapter name: `console`, `ultramsg`, or `mock`. Production forbids `mock`. |
| `SMS_FALLBACK` | Optional fallback adapter: `mock`. Production forbids this setting. |
| `SMS_TIMEOUT_MS` | Optional UltraMsg fallback timeout in milliseconds; defaults to 3000. |
| `ULTRAMSG_INSTANCE_ID` | UltraMsg instance identifier for `SMS_PROVIDER=ultramsg`. |
| `ULTRAMSG_TOKEN` | UltraMsg API token; secrets must not be logged. |
| `OTP_DEMO_CODE` | Optional six-digit non-production demo OTP. Production forbids this setting. |
| `PAYMENT_PROVIDER` | Defaults to `unconfigured`, which returns 503 for payment initiation. Set `mock` explicitly to simulate payment success for demos in any environment. |
| `MOCK_PAYMENT_SECRET` | Private HMAC key of at least 32 characters. Required when `PAYMENT_PROVIDER=mock`. |
| `PAYMENT_RETURN_URL` | Optional HTTPS storefront return page. The backend adds `payment_id` and passes the URL to the payment adapter. |
| `STORAGE_PROVIDER` | Explicitly set `local` or `s3` in production. Defaults to `local` outside production (ADR-026). |
| `LOCAL_MEDIA_DIRECTORY` | Local adapter root for uploaded media. Defaults to `var/media`. |
| `MEDIA_DELIVERY_ORIGIN` | Stable base URL serving uploaded product images and Grandma audio. |
| `S3_BUCKET` | Production object-storage bucket name for images and audio |
| `S3_REGION` | Region of the production S3 bucket |
| `PUBLIC_WEB_ORIGIN` | Stable website origin used to form `VoiceMessage.public_url` and the printed QR payload |

Production S3 credentials come from the deployment identity or secret store. Configure `S3_BUCKET` and `S3_REGION` when `STORAGE_PROVIDER=s3`. The media delivery origin must yield stable URLs for `image_url` and `audio_url`; never store temporary upload URLs in those columns. Local uploads are served beneath `/media`; configure the public media origin to match. The same storage module supports image and audio media, while each feature validates its own file types and size. The exact delivery origin and website origin are configured per deployment.

### Local media on a single production host

Create a dedicated directory writable by the backend process. With Docker Compose, mount it on the backend service using `volumes: [/srv/monat-media:/data/monat-media]`. On a direct install, set `LOCAL_MEDIA_DIRECTORY` to the host directory. The reverse proxy forwards `/media/` to the backend under the public HTTPS host. For MONAT's deployed API hostname, use the following values with the example container mount.

```dotenv
STORAGE_PROVIDER=local
LOCAL_MEDIA_DIRECTORY=/data/monat-media
MEDIA_DELIVERY_ORIGIN=https://api.mouna.abdkrj.site/media/
```

The storage adapter appends `images/` or `audio/` to the delivery URL. Include the media directory in backups alongside PostgreSQL. Verify the deployment by uploading media and fetching the returned URL from outside the host.

The application writes product images under `images/` and Grandma recordings under `audio/`. The deployment identity needs permission to write objects to these prefixes. The media delivery origin must serve those same paths, including any base path configured in `MEDIA_DELIVERY_ORIGIN`. Set `PUBLIC_WEB_ORIGIN` to the customer website origin so printed QR codes open its `/voice/{uuid}` page.
| `STORAGE_PROVIDER` | `local` in development; `s3` in production (ADR-026) |
| `S3_BUCKET` | Production object-storage bucket name for images and audio |
| `S3_REGION` | Region of the production S3 bucket |
| `PUBLIC_WEB_ORIGIN` | Stable website origin used to form `VoiceMessage.public_url` and the printed QR payload |

Production S3 credentials come from the deployment identity or secret store. The media delivery origin must yield stable URLs for `image_url` and `audio_url`; never store temporary upload URLs in those columns. The exact delivery origin and website origin are configured per deployment. Upload/QR implementation is pending.

Do not put provider secrets in the repository. Document the variable name in this file when an ADR selects the vendor.

`ConfigService` is the only reader. Feature services do not read `process.env`.

The currency code and platform name also exist as `SystemSetting` rows because they are read through the public settings endpoint. There is no locale setting; the product is Arabic only (ADR-017). Environment variables do not override those business settings.

The approved initial subscription payment deadline is 30 minutes and the platform commission is 10%. Both are stored in the `system_settings` singleton, not environment variables. They are configured in `mouna_dev`; other environments require explicit provisioning. Check existing values before provisioning and do not overwrite intentional changes. A dashboard for later commission changes remains future work.
