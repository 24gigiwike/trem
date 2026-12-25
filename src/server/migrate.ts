import { readdir, readFile } from 'node:fs/promises';
import { getNeonPool } from './neon.ts';
import { logSafeError } from './logging.ts';

const migrationDirectory = new URL('./migrations/', import.meta.url);
const migrationLockId = 724523018;

export async function initDatabase(): Promise<void> {
  const migrationNames = (await readdir(migrationDirectory))
    .filter((name) => /^\d+_[a-z0-9_]+\.sql$/i.test(name))
    .sort();
  const pool = getNeonPool();
  const client = await pool.connect();
  const appliedMigrations: string[] = [];

  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [migrationLockId]);

    const ledgerExists = await client.query<{ exists: boolean }>(
      "SELECT to_regclass('public.tremp_schema_migrations') IS NOT NULL AS exists"
    );
    if (!ledgerExists.rows[0]?.exists) {
      const existingTables = await client.query<{ table_name: string }>(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         ORDER BY table_name`
      );
      if (existingTables.rowCount) {
        throw new Error(
          `Refusing to apply the initial TREMP migration over an untracked schema (${existingTables.rows
            .map((row) => row.table_name)
            .join(', ')}). Back up and reconcile the existing schema first.`
        );
      }
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS tremp_schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const appliedRows = await client.query<{ version: string }>(
      'SELECT version FROM tremp_schema_migrations'
    );
    const applied = new Set(appliedRows.rows.map((row) => row.version));

    for (const migrationName of migrationNames) {
      if (applied.has(migrationName)) continue;

      const migrationSql = await readFile(new URL(migrationName, migrationDirectory), 'utf8');
      await client.query(migrationSql);
      await client.query('INSERT INTO tremp_schema_migrations (version) VALUES ($1)', [migrationName]);
      appliedMigrations.push(migrationName);
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      logSafeError('Failed to roll back TREMP schema migrations.', rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }

  if (appliedMigrations.length) {
    console.log(`Applied TREMP database migrations: ${appliedMigrations.join(', ')}`);
  }
}
