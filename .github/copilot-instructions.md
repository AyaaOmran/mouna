# MONAT backend rules (Developer 1: Identity)

- NestJS 12, native ESM, TypeScript NodeNext. Relative imports MUST end with `.js`. No `require`, `__dirname`.
- TypeORM + PostgreSQL. `synchronize: false`. Never edit an existing migration.
- Vitest only. Import `describe/it/expect/vi` from `vitest`.
- class-validator DTOs (whitelist, forbidNonWhitelisted). Never return entities, `password_hash`, `token_hash`, or `code_hash`.
- Errors: throw Nest exceptions with stable English codes; user-facing messages are Arabic only.
- Do NOT invent endpoints, fields, enums, or business rules. If something is not in the docs, stop and ask.
- Authority: docs/features/authentication.md, docs/engineering/SECURITY.md, docs/api/swagger.yaml (paths /auth/*), docs/product/BUSINESS_LOGIC.md (Identity).
- Passwords: Argon2id. Access token: JWT 15 min. Refresh token: opaque, 32 random bytes, stored as SHA-256, 30 days, rotated on refresh, revoked on logout; reuse of a revoked token revokes the user's other refresh tokens.
- OTP: 6 digits, 5 min expiry, max 5 attempts, stored hashed, constant-time compare, never logged or returned.
- Registration creates an OtpChallenge only; the User is created after OTP success, in one transaction.
- SMS goes through a `SmsSender` interface; empty SMS_PROVIDER fails closed. No vendor SDK.
- Services own business rules; controllers stay thin. Services live in src/modules/identity/.
- NEVER run git commands (add, commit, push, merge, rebase, checkout, reset). Only edit files in the working tree. The developer reviews and commits manually.
- Never edit .env, package-lock.json by hand, existing migrations, or files outside src/modules/identity and src/database unless asked.
- Never install packages without asking first. List the command and wait.