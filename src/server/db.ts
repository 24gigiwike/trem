import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { getNeonPool } from './neon.ts';
import { logSafeError } from './logging.ts';

type SqlParameters = readonly unknown[];

export interface RunResult {
  changes: number;
}

function toPostgresPlaceholders(sql: string): string {
  let result = '';
  let parameterIndex = 0;
  let quote: "'" | '"' | '`' | null = null;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index];
    const nextCharacter = sql[index + 1];

    if (lineComment) {
      result += character;
      if (character === '\n') lineComment = false;
      continue;
    }

    if (blockComment) {
      result += character;
      if (character === '*' && nextCharacter === '/') {
        result += nextCharacter;
        index += 1;
        blockComment = false;
      }
      continue;
    }

    if (quote) {
      result += character;
      if (character === quote) {
        if (nextCharacter === quote) {
          result += nextCharacter;
          index += 1;
        } else {
          quote = null;
        }
      } else if (character === '\\' && quote !== '`' && nextCharacter) {
        result += nextCharacter;
        index += 1;
      }
      continue;
    }

    if (character === '-' && nextCharacter === '-') {
      result += `${character}${nextCharacter}`;
      index += 1;
      lineComment = true;
    } else if (character === '/' && nextCharacter === '*') {
      result += `${character}${nextCharacter}`;
      index += 1;
      blockComment = true;
    } else if (character === "'" || character === '"' || character === '`') {
      quote = character;
      result += character;
    } else if (character === '?') {
      parameterIndex += 1;
      result += `$${parameterIndex}`;
    } else {
      result += character;
    }
  }

  return result;
}

class PostgresDatabase {
  private readonly transactions = new AsyncLocalStorage<PoolClient>();
  private poolInstance: Pool | undefined;

  private get pool() {
    this.poolInstance ??= getNeonPool();
    return this.poolInstance;
  }

  private get executor(): PoolClient | ReturnType<typeof getNeonPool> {
    return this.transactions.getStore() ?? this.pool;
  }

  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    parameters: SqlParameters = []
  ): Promise<QueryResult<T>> {
    return this.executor.query<T>(sql, [...parameters]);
  }

  prepare(sql: string) {
    const postgresSql = toPostgresPlaceholders(sql);
    return {
      get: async <T extends QueryResultRow = QueryResultRow>(...parameters: unknown[]): Promise<T | undefined> => {
        const result = await this.query<T>(postgresSql, parameters);
        return result.rows[0];
      },
      all: async <T extends QueryResultRow = QueryResultRow>(...parameters: unknown[]): Promise<T[]> => {
        const result = await this.query<T>(postgresSql, parameters);
        return result.rows;
      },
      run: async (...parameters: unknown[]): Promise<RunResult> => {
        const result = await this.query(postgresSql, parameters);
        return { changes: result.rowCount ?? 0 };
      },
    };
  }

  async transaction<T>(callback: () => Promise<T>): Promise<T> {
    if (this.transactions.getStore()) {
      throw new Error('Nested database transactions are not supported.');
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await this.transactions.run(client, callback);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        logSafeError('Failed to roll back Neon Postgres transaction.', rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    if (this.poolInstance) await this.poolInstance.end();
  }
}

export const db = new PostgresDatabase();
