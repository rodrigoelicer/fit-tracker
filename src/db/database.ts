/**
 * Interfaz mínima de base de datos que usa toda la app.
 *
 * La implementan dos adaptadores: `fromExpo` (expo-sqlite, en el teléfono) y
 * `createTestDb` (node:sqlite, en las pruebas). Todo el código de `src/db` y
 * `src/domain` depende solo de esta interfaz, nunca de expo-sqlite, para poder
 * probarse en Node.
 */
export type SqlValue = string | number | null;

export interface RunResult {
  lastInsertRowId: number;
  changes: number;
}

export interface Db {
  /** Ejecuta una o varias sentencias sin parámetros. */
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SqlValue[]): Promise<RunResult>;
  getFirstAsync<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Hace rollback si `task` lanza un error. No anidar. */
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
