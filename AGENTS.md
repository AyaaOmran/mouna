# MONAT agent instructions

MONAT (مونة الجدّات) is a modular-monolith NestJS API. ESM, TypeScript, PostgreSQL, TypeORM, Swagger, Vitest, Redis, and BullMQ are fixed.

## Before coding

1. Read the feature file in `docs/features/` and `docs/product/BUSINESS_LOGIC.md`.
2. If the work touches status changes, read `docs/architecture/STATE_MACHINES.md`.
3. If the work touches schema or HTTP, read `docs/database/DATABASE_DESIGN.md` and the relevant paths in `docs/api/swagger.yaml` (contract v3.6.0).
4. Apply the skill `monat-feature-workflow`. Load `nestjs-universe` when editing NestJS code.
5. Do not invent business rules, entities, endpoints, or providers. Gaps belong in `docs/planning/OPEN_QUESTIONS.md`.

## Invariants

- `synchronize: false`. Schema changes are migrations only. The application never runs migrations on boot.
- An applied migration is immutable. Fix forward; do not edit, delete, renumber, or reorder it.
- Integer primary keys. UUID only on `VoiceMessage` for public QR lookup.
- Controllers validate and map DTOs. Services own business rules. Repositories stay inside the owning module.
- Do not return password hashes, refresh-token hashes, or OTP hashes.
- Human-readable product text is Arabic only, RTL. There is no `Accept-Language` and no language switcher. Field names, enums, status codes, error codes, permission keys, code, comments, and documentation stay English technical names.
- A feature stays Not Started, In Progress, Blocked, or Implemented until its required tests have been executed and passed. Only then mark it Verified.
- After a feature change, update the feature file, `docs/planning/IMPLEMENTATION_STATUS.md`, and `docs/planning/IMPLEMENTATION_PROGRESS.md`.

## Final verification

- Complete the feature implementation and review its changes before writing, updating, or running feature tests.
- Hand off the final testing phase to a separate agent using the Luna model. Use that agent for test changes, test execution, and reporting results. If a test exposes an implementation defect, fix it in the implementation phase and return verification to Luna.
- Record the commands and results. Mark a feature Verified only after its required tests pass.

## Where detail lives

Design docs are not repeated here. Start at `README.md` in this package, then the feature file.
