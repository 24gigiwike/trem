import { createRealtime, rawSql } from '@neon/realtime/server';
import { Pool } from 'pg';
import { logSafeError } from './logging.ts';

let pool: Pool | undefined;
let realtime: ReturnType<typeof createRealtime> | undefined;

function requireEnv(name: 'DATABASE_URL' | 'NEON_REALTIME_SECRET' | 'NEON_REALTIME_URL'): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required to use Neon services.`);
  }
  return value;
}

export function getNeonPool(): Pool {
  if (!pool) {
    const connectionString = new URL(requireEnv('DATABASE_URL'));
    connectionString.searchParams.set('sslmode', 'verify-full');
    pool = new Pool({
      connectionString: connectionString.toString(),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 30_000,
      keepAlive: true,
    });
    pool.on('error', (error) => {
      logSafeError('Neon Postgres pool error.', error);
    });
  }
  return pool;
}

function getRealtime(): ReturnType<typeof createRealtime> {
  if (!realtime) {
    const databaseUrl = new URL(requireEnv('DATABASE_URL'));
    const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
    if (!databaseName) {
      throw new Error('DATABASE_URL must include a database name for Neon Realtime.');
    }

    realtime = createRealtime({
      url: requireEnv('NEON_REALTIME_URL'),
      secret: requireEnv('NEON_REALTIME_SECRET'),
      db: databaseName,
    });
  }
  return realtime;
}

export function sealNeonHealthQuery() {
  return getRealtime().query(rawSql<{ connected: boolean }>('SELECT true AS connected')).seal();
}
