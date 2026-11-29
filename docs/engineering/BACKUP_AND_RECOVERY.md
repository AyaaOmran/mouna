# Backup and recovery

Payments, orders, and stock make a backup necessary before production migrations. The host and the backup tool are not selected. The rules below still apply.

- Take a logical backup before every production migration. Use `pg_dump -Fc` (or the host's equivalent) and verify the dump can be listed or read before running the migration.
- Keep the backup until the new version has served real checkouts.
- A destructive migration (`DROP`, type narrowing, data rewrite) needs a restore rehearsal on a disposable database before it is approved.
- Restore drills are required before the first production launch. Record the drill in the progress log. Until a host exists, the drill cannot be executed and production launch stays blocked.
- Point-in-time recovery is desirable and not designed here, because it depends on the host.
- Redis holds queues, not the ledger. Losing Redis may delay OTP, expiry, and reminders. The sweep jobs repair expiry and reminders. OTP challenges remain in PostgreSQL and the user can start again through the existing endpoints. Do not store the only copy of an order in Redis.
- A failed migration stops the deploy. Do not start the new application on a half-migrated schema.
- Restore order after a bad migration: stop the deploy, keep the old application running, restore the verified backup or fix forward with a reviewed migration. Do not improvise a down migration during an incident. See [DATABASE_MIGRATIONS.md](../database/DATABASE_MIGRATIONS.md).
