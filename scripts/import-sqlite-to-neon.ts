import '../src/server/loadEnv.ts';
import { DatabaseSync } from 'node:sqlite';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { db } from '../src/server/db.ts';
import { initDatabase } from '../src/server/migrate.ts';

const tableOrder = [
  'users',
  'vendor_profiles',
  'sessions',
  'password_reset_tokens',
  'verification_applications',
  'agency_team_members',
  'kyc_documents',
  'subscriptions',
  'properties',
  'property_promotions',
  'payment_orders',
  'boost_batch_items',
  'saved_properties',
  'enquiries',
  'support_enquiries',
  'payment_events',
  'notifications',
  'audit_logs',
  'newsletter_subscribers',
  'admin_bootstrap',
  'property_legal_documents',
] as const;

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function importSqliteRecords(): Promise<void> {
  const configuredPath = process.env.SQLITE_MIGRATION_PATH;
  if (!configuredPath) {
    throw new Error('Set SQLITE_MIGRATION_PATH to a SQLite backup file before importing.');
  }

  const sourcePath = path.resolve(configuredPath);
  const sourceStat = await stat(sourcePath);
  if (!sourceStat.isFile()) {
    throw new Error(`SQLite migration source is not a file: ${sourcePath}`);
  }

  await initDatabase();
  const source = new DatabaseSync(sourcePath, { readOnly: true });
  const report: Record<string, { inserted: number; duplicates: number; failed: number }> = {};
  let totalInserted = 0;
  let totalDuplicates = 0;
  let totalFailed = 0;

  try {
    source.exec('PRAGMA query_only = ON');
    const sourceTables = new Set(
      (source.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>)
        .map((row) => row.name)
    );

    for (const tableName of tableOrder) {
      if (!sourceTables.has(tableName)) {
        console.log(`Skipped missing SQLite table: ${tableName}`);
        continue;
      }

      const sourceColumns = (
        source.prepare(`PRAGMA table_info(${quoteIdentifier(tableName)})`).all() as Array<{ name: string }>
      ).map((column) => column.name);
      const targetColumns = await db.query<{ column_name: string }>(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1`,
        [tableName]
      );
      const targetColumnNames = new Set(targetColumns.rows.map((column) => column.column_name));
      const unsupportedColumns = sourceColumns.filter((column) => !targetColumnNames.has(column));
      if (unsupportedColumns.length) {
        console.error(
          `Skipped SQLite table ${tableName}; target schema lacks source columns: ${unsupportedColumns.join(', ')}`
        );
        report[tableName] = { inserted: 0, duplicates: 0, failed: 1 };
        totalFailed += 1;
        continue;
      }

      const rows = source.prepare(`SELECT * FROM ${quoteIdentifier(tableName)}`).iterate() as Iterable<
        Record<string, unknown>
      >;
      const columns = sourceColumns.map(quoteIdentifier);
      const placeholders = sourceColumns.map((_, index) => `$${index + 1}`).join(', ');
      const insertSql = `INSERT INTO ${quoteIdentifier(tableName)} (${columns.join(', ')})
        VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
      const tableReport = { inserted: 0, duplicates: 0, failed: 0 };

      for (const row of rows) {
        try {
          const result = await db.query(insertSql, sourceColumns.map((column) => row[column]));
          if (result.rowCount) tableReport.inserted += 1;
          else tableReport.duplicates += 1;
        } catch (error) {
          tableReport.failed += 1;
          const key = row.id ?? row.email ?? row.token_hash ?? '(composite key)';
          const message = error instanceof Error ? error.message : String(error);
          console.error(`Failed importing ${tableName} record ${String(key)}: ${message}`);
        }
      }

      report[tableName] = tableReport;
      totalInserted += tableReport.inserted;
      totalDuplicates += tableReport.duplicates;
      totalFailed += tableReport.failed;
    }
  } finally {
    source.close();
  }

  console.log(
    JSON.stringify(
      {
        sourcePath,
        tables: report,
        totals: { inserted: totalInserted, duplicates: totalDuplicates, failed: totalFailed },
      },
      null,
      2
    )
  );
  if (totalFailed) process.exitCode = 1;
}

importSqliteRecords()
  .catch((error) => {
    console.error('SQLite-to-Neon import failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });
