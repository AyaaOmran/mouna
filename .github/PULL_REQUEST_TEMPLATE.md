## Evidence

- Authority consulted (feature/ADR/API/database/security):
- Scope and excluded work:
- API or schema change (Swagger version/migration, or none):
- Tests or validation actually run, with result:
- Remaining open question or limitation:

## Review gates

- [ ] I did not invent behavior absent from the authoritative docs.
- [ ] I updated the feature file, implementation status, and progress log when this changes a feature.
- [ ] I ran `npm run api:lint` if `docs/api/swagger.yaml` changed.
- [ ] If a migration changed: it is new (not an edit of an applied file), `up` and `down` are both written, it applied to an empty database, and the drift check passed.
- [ ] A destructive or locking migration has a backup note and a lock-time review.
- [ ] A reviewer is requested for auth, payments, migrations, state-machine, dependency-major, or public-contract changes.
