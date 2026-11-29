import { DatabaseSync } from 'node:sqlite';

import type { Db, SqlValue } from './database';
import { migrate } from './schema';

/** Base SQLite en memoria (node:sqlite) con la misma interfaz que usa la app. Solo para pruebas. */
export function createTestDb(): Db {
  const raw = new DatabaseSync(':memory:');
  return {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params: SqlValue[] = []) {
      const result = raw.prepare(sql).run(...params);
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
    },
    async getFirstAsync<T>(sql: string, params: SqlValue[] = []) {
      const row = raw.prepare(sql).get(...params);
      return row ? ({ ...row } as T) : null;
    },
    async getAllAsync<T>(sql: string, params: SqlValue[] = []) {
      return raw.prepare(sql).all(...params).map((row) => ({ ...row }) as T);
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/** Base de pruebas con el esquema y el catálogo inicial ya creados. */
export async function createMigratedTestDb(): Promise<Db> {
  const db = createTestDb();
  await migrate(db);
  return db;
}
