# Vitest

- `*.spec.ts` beside the code. E2E in `test/`.
- Import `describe`, `it`, `expect`, and `vi` from `vitest`; use `vi.fn`, `vi.spyOn`, and `vi.mock`. Use `@nestjs/testing` for Nest dependency-injection tests.
- Build the app through the same bootstrap helper the production `main.ts` uses, so pipes and filters match.
- Integration tests apply migrations once in a global setup, then truncate application tables between tests. They do not use `synchronize: true` and do not truncate `migrations`.
- The test bootstrap requires `NODE_ENV=test` and `DB_DATABASE` ending in `_test`; it fails rather than touching another database.
- A green local unit run does not replace the integration cases named on the feature.
