import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import type { Db, SqlValue } from './database';
import { migrate } from './schema';

const REAL_NOTES_URL = new URL('../domain/__fixtures__/notas.txt', import.meta.url);

/**
 * Notas reales de entrenamiento del dueño de la app, contra las que se comprobaron a mano las
 * estadísticas. Son datos privados y no se versionan: el archivo existe solo en su equipo. Las
 * pruebas que lo necesitan usan `describe.skipIf(REAL_NOTES === null)`.
 */
export const REAL_NOTES: string | null = existsSync(REAL_NOTES_URL)
  ? readFileSync(REAL_NOTES_URL, 'utf8')
  : null;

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

/**
 * Ejercicios que la app sembraba con el esquema 2 y que hoy el catálogo siembra con otro nombre: el
 * nombre de entonces y el de hoy. Sirven para armar una base o un respaldo como los dejaba esa versión.
 */
export const SCHEMA_2_CATALOG_NAMES: readonly (readonly [string, string])[] = [
  ['Biceps', 'Dumbbell curl'],
  ['Triceps overhead', 'Overhead triceps extension'],
  ['Press de hombro', 'Dumbbell shoulder press'],
  ['Remo con mancuerna', 'Dumbbell row'],
  ['Sentadilla', 'Squats'],
  ['Trote', 'Running'],
  ['Bici', 'Indoor cycling'],
];

/** Base en el esquema 2 con el catálogo tal como lo sembraba la app con ese esquema. */
export async function createSchema2TestDb(): Promise<Db> {
  const db = createTestDb();
  await migrate(db, 2);
  for (const [then, now] of SCHEMA_2_CATALOG_NAMES) {
    const { changes } = await db.runAsync('UPDATE exercises SET name = ? WHERE name = ?', [then, now]);
    if (changes !== 1) throw new Error(`${now} no está en el catálogo`);
  }
  return db;
}
