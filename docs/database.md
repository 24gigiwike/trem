# TREMP database operations

## Production and demo adapters

Production builds must set `VITE_AUTH_ADAPTER=api`; Express routes use the server-only `DATABASE_URL` and Neon PostgreSQL. Set stable `TREM_SESSION_SECRET` and `TREM_WEBHOOK_SECRET` values (at least 32 characters each) in the server environment. Do not prefix database credentials or these secrets with `VITE_`.

`VITE_AUTH_ADAPTER=local_demo` selects the isolated browser IndexedDB demo. It does not use or fall back to PostgreSQL. API request failures remain API failures.

The existing Neon Realtime service uses `NEON_REALTIME_URL` and the server-only `NEON_REALTIME_SECRET`.

## Schema migrations

Schema migrations run during server startup and can be applied explicitly with:

```powershell
npm run db:migrate
```

Versioned SQL files live in `src/server/migrations`. Applied migrations are recorded in `tremp_schema_migrations` and run in a transaction under a PostgreSQL advisory lock. Do not edit an already-applied migration; add a new numbered migration instead. The initial migration refuses to adopt an existing untracked public schema.

## Importing an SQLite backup

The importer requires a consistent SQLite main database or backup file; a `-wal` sidecar alone is not a valid source. It opens the source read-only, leaves it unchanged, copies records in foreign-key dependency order, preserves IDs and hashes, and uses `ON CONFLICT DO NOTHING` so retries do not overwrite existing PostgreSQL rows. It reports inserted, duplicate, skipped-table, and failed-record counts. Any source column missing from the target schema causes that table to be skipped for review.

In PowerShell, point the importer at a backup and run:

```powershell
$env:SQLITE_MIGRATION_PATH = 'C:\backups\trem.db'
npm run db:import-sqlite
```

The importer applies pending PostgreSQL schema migrations first. Review its report and resolve any failed records before retrying. Do not point it at the workspace's WAL sidecar.

## Verification

`npm run neon:smoke` checks the app's Postgres connection and a live Realtime query. For route-level integration tests, start the API with its environment configured and run `npm run neon:integration` in another terminal. The test harness uses random test identities and removes their database rows and uploaded test files afterward.
