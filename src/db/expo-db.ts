import type { SQLiteDatabase } from 'expo-sqlite';

import type { Db } from './database';

const cache = new WeakMap<SQLiteDatabase, Db>();

/** Adapta una base de expo-sqlite a la interfaz `Db`. Devuelve siempre el mismo objeto por base. */
export function fromExpo(raw: SQLiteDatabase): Db {
  const cached = cache.get(raw);
  if (cached) return cached;

  const db: Db = {
    execAsync: (sql) => raw.execAsync(sql),
    runAsync: async (sql, params = []) => {
      const result = await raw.runAsync(sql, params);
      return { lastInsertRowId: result.lastInsertRowId, changes: result.changes };
    },
    getFirstAsync: <T>(sql: string, params: (string | number | null)[] = []) =>
      raw.getFirstAsync<T>(sql, params),
    getAllAsync: <T>(sql: string, params: (string | number | null)[] = []) =>
      raw.getAllAsync<T>(sql, params),
    withTransactionAsync: (task) => raw.withTransactionAsync(task),
  };
  cache.set(raw, db);
  return db;
}
