/**
 * Respaldo completo de la base en un archivo JSON. Las filas se guardan tal como están en las
 * tablas (nombres de columna del esquema) para poder restaurarlas conservando sus ids.
 */
import type { Db, SqlValue } from './database';
import { renameLegacyExercises } from './schema';

export interface BackupFile {
  app: 'fit-tracker';
  version: 1;
  exportedAt: string;
  exercises: Record<string, unknown>[];
  workouts: Record<string, unknown>[];
  workoutExercises: Record<string, unknown>[];
  sets: Record<string, unknown>[];
  dayNotes: Record<string, unknown>[];
  settings: Record<string, unknown>[];
}

type TableKey = 'exercises' | 'workouts' | 'workoutExercises' | 'sets' | 'dayNotes' | 'settings';

interface TableSpec {
  key: TableKey;
  table: string;
  /** Lista fija: los nombres de columna nunca vienen del archivo. */
  columns: readonly string[];
  orderBy: string;
}

/** En orden de inserción (padres primero). Para borrar se recorre al revés. */
const TABLES: readonly TableSpec[] = [
  {
    key: 'exercises',
    table: 'exercises',
    columns: ['id', 'name', 'kind', 'category', 'uses_weight', 'uses_band', 'rest_seconds'],
    orderBy: 'id',
  },
  {
    key: 'workouts',
    table: 'workouts',
    columns: ['id', 'date', 'title', 'note', 'started_at', 'finished_at', 'source'],
    orderBy: 'id',
  },
  {
    key: 'workoutExercises',
    table: 'workout_exercises',
    // `difficulty` llegó con el esquema 2: un respaldo anterior no la trae y queda en NULL.
    columns: ['id', 'workout_id', 'exercise_id', 'position', 'label', 'difficulty'],
    orderBy: 'id',
  },
  {
    key: 'sets',
    table: 'sets',
    columns: [
      'id',
      'workout_exercise_id',
      'position',
      'weight_kg',
      'reps',
      'band_reps',
      'duration_s',
      'distance_km',
      'done',
      'done_at',
    ],
    orderBy: 'id',
  },
  { key: 'dayNotes', table: 'day_notes', columns: ['id', 'date', 'text'], orderBy: 'id' },
  { key: 'settings', table: 'settings', columns: ['key', 'value'], orderBy: 'key' },
];

/** Ajustes transitorios que no se respaldan. */
const TRANSIENT_SETTINGS = ['rest_timer'];

export async function exportBackup(db: Db, now: Date = new Date()): Promise<BackupFile> {
  const backup: BackupFile = {
    app: 'fit-tracker',
    version: 1,
    exportedAt: now.toISOString(),
    exercises: [],
    workouts: [],
    workoutExercises: [],
    sets: [],
    dayNotes: [],
    settings: [],
  };
  for (const spec of TABLES) {
    const where =
      spec.key === 'settings'
        ? `WHERE key NOT IN (${TRANSIENT_SETTINGS.map(() => '?').join(', ')})`
        : '';
    const params = spec.key === 'settings' ? TRANSIENT_SETTINGS : [];
    backup[spec.key] = await db.getAllAsync<Record<string, unknown>>(
      `SELECT ${spec.columns.join(', ')} FROM ${spec.table} ${where} ORDER BY ${spec.orderBy}`,
      params,
    );
  }
  return backup;
}

const INVALID = 'This file is not a valid Fit Tracker backup.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Dice si el texto es un respaldo completo y no un archivo de entrenamientos para importar. Con
 * esto la pantalla de importar sabe qué hacer con el archivo elegido, sin que la persona tenga
 * que decirlo.
 */
export function isBackupFile(json: string): boolean {
  try {
    const data: unknown = JSON.parse(json);
    return (
      isRecord(data) &&
      data.app === 'fit-tracker' &&
      data.type !== 'import' &&
      Array.isArray(data.workoutExercises)
    );
  } catch {
    return false;
  }
}

export function parseBackup(json: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("The file couldn't be read: it is not valid JSON.");
  }
  if (!isRecord(data) || data.app !== 'fit-tracker') throw new Error(INVALID);
  if (data.type === 'import') {
    throw new Error('This file has workouts to import; it is not a backup.');
  }
  if (data.version !== 1) {
    throw new Error('This backup is from a version of the app that cannot be restored here.');
  }
  if (typeof data.exportedAt !== 'string') throw new Error(INVALID);
  for (const spec of TABLES) {
    const rows = data[spec.key];
    if (!Array.isArray(rows) || !rows.every(isRecord)) throw new Error(INVALID);
  }
  return data as unknown as BackupFile;
}

function toSqlValue(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  throw new Error(INVALID);
}

/**
 * Reemplaza TODO el contenido de la base por el del respaldo, en una sola transacción. Un respaldo
 * de antes de los nombres en inglés queda con los nombres nuevos, igual que la base migrada.
 */
export async function restoreBackup(
  db: Db,
  backup: BackupFile,
): Promise<{ workouts: number; sets: number; exercises: number }> {
  await db.withTransactionAsync(async () => {
    for (const spec of [...TABLES].reverse()) {
      await db.runAsync(`DELETE FROM ${spec.table}`);
    }
    for (const spec of TABLES) {
      const sql = `INSERT INTO ${spec.table} (${spec.columns.join(', ')}) VALUES (${spec.columns
        .map(() => '?')
        .join(', ')})`;
      for (const row of backup[spec.key]) {
        await db.runAsync(
          sql,
          spec.columns.map((column) => toSqlValue(row[column])),
        );
      }
    }
    await renameLegacyExercises(db);
  });
  return {
    workouts: backup.workouts.length,
    sets: backup.sets.length,
    exercises: backup.exercises.length,
  };
}
