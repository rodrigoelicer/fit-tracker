import { CATALOG } from '@/domain/catalog';

import type { Db } from './database';

export const DATABASE_NAME = 'fit-tracker.db';

type Migration = (db: Db) => Promise<void>;

const migration1: Migration = async (db) => {
  await db.execAsync(`
    CREATE TABLE exercises (
      id INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      kind TEXT NOT NULL CHECK (kind IN ('strength', 'timed', 'cardio')),
      category TEXT NOT NULL CHECK (category IN ('fuerza', 'calistenia', 'cardio')),
      uses_weight INTEGER NOT NULL DEFAULT 0,
      uses_band INTEGER NOT NULL DEFAULT 0,
      rest_seconds INTEGER NOT NULL DEFAULT 150
    );

    CREATE TABLE workouts (
      id INTEGER PRIMARY KEY NOT NULL,
      date TEXT NOT NULL,
      title TEXT,
      note TEXT,
      started_at TEXT,
      finished_at TEXT,
      source TEXT NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'import'))
    );
    CREATE INDEX workouts_date ON workouts (date);

    CREATE TABLE workout_exercises (
      id INTEGER PRIMARY KEY NOT NULL,
      workout_id INTEGER NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
      exercise_id INTEGER NOT NULL REFERENCES exercises (id),
      position INTEGER NOT NULL,
      label TEXT
    );
    CREATE INDEX workout_exercises_workout ON workout_exercises (workout_id);
    CREATE INDEX workout_exercises_exercise ON workout_exercises (exercise_id);

    CREATE TABLE sets (
      id INTEGER PRIMARY KEY NOT NULL,
      workout_exercise_id INTEGER NOT NULL REFERENCES workout_exercises (id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      weight_kg REAL,
      reps INTEGER,
      band_reps INTEGER,
      duration_s INTEGER,
      distance_km REAL,
      done INTEGER NOT NULL DEFAULT 1,
      done_at TEXT
    );
    CREATE INDEX sets_workout_exercise ON sets (workout_exercise_id);

    CREATE TABLE day_notes (
      id INTEGER PRIMARY KEY NOT NULL,
      date TEXT NOT NULL,
      text TEXT NOT NULL
    );

    CREATE TABLE settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  for (const entry of CATALOG) {
    await db.runAsync(
      `INSERT INTO exercises (name, kind, category, uses_weight, uses_band, rest_seconds)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        entry.name,
        entry.kind,
        entry.category,
        entry.usesWeight ? 1 : 0,
        entry.usesBand ? 1 : 0,
        entry.restSeconds,
      ],
    );
  }
};

/** Dificultad percibida de cada ejercicio en la sesión (más de 0 y hasta 10). NULL = sin anotar. */
const migration2: Migration = async (db) => {
  await db.execAsync('ALTER TABLE workout_exercises ADD COLUMN difficulty REAL');
};

/**
 * Nombres de ejercicios que cambiaron: el anterior y el definitivo. Los nueve primeros van a un
 * ejercicio del catálogo, que guarda el anterior como alias; el resto los crearon importaciones
 * anteriores.
 *
 * Cada par apunta directo al nombre definitivo y ningún nombre nuevo es a la vez uno anterior: así
 * una sola pasada termina en el nombre final, sea cual sea el nombre con que parte la base. Si un
 * nombre cambia otra vez, se corrige el destino de sus pares en vez de agregar uno encadenado.
 */
export const RENAMED_EXERCISES: readonly (readonly [string, string])[] = [
  ['Remo con mancuerna', 'Dumbbell row'],
  ['Press de hombro', 'Dumbbell shoulder press'],
  ['Shoulder press', 'Dumbbell shoulder press'],
  ['Sentadilla', 'Squats'],
  ['Trote', 'Running'],
  ['Bici', 'Indoor cycling'],
  ['Biceps', 'Dumbbell curl'],
  ['Triceps overhead', 'Overhead triceps extension'],
  ['French press', 'Overhead triceps extension'],
  ['Aducción caderas', 'Hip adduction'],
  ['Contracción pierna sentado', 'Seated leg curl'],
  ['Extensión pierna', 'Leg extension'],
  ['Sentadilla press sentado', 'Seated leg press'],
  ['Remo barra', 'Barbell row'],
  ['Estocadas', 'Lunges'],
  ['Peso muerto rumano', 'Romanian deadlift'],
  ['Salto cuerda', 'Jump rope'],
  ['Triceps polea', 'Cable triceps'],
  ['Kickbacks polea', 'Cable kickbacks'],
  ['Front delts barra', 'Barbell front raise'],
  ['Barra abs', 'Hanging leg raises'],
  ['Glute', 'Glute machine'],
];

/**
 * Pasa al nombre nuevo cada ejercicio que todavía tiene el anterior (sin distinguir mayúsculas,
 * como la columna). Si ya existen los dos, las sesiones del anterior pasan al nuevo y el anterior
 * se borra. Usar dentro de una transacción. También se aplica al restaurar un respaldo antiguo.
 */
export async function renameLegacyExercises(db: Db): Promise<void> {
  const findId = async (name: string) =>
    (await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM exercises WHERE name = ? COLLATE NOCASE',
      [name],
    ))?.id ?? null;

  for (const [oldName, newName] of RENAMED_EXERCISES) {
    const oldId = await findId(oldName);
    if (oldId === null) continue;
    const newId = await findId(newName);
    if (newId === null) {
      await db.runAsync('UPDATE exercises SET name = ? WHERE id = ?', [newName, oldId]);
    } else {
      await db.runAsync('UPDATE workout_exercises SET exercise_id = ? WHERE exercise_id = ?', [
        newId,
        oldId,
      ]);
      await db.runAsync('DELETE FROM exercises WHERE id = ?', [oldId]);
    }
  }
}

/**
 * Ejercicios en inglés, para las bases que ya estaban instaladas. En una base nueva la migración 1
 * ya siembra el catálogo con los nombres nuevos y esta no cambia nada.
 */
const migration3: Migration = renameLegacyExercises;

/** Las migraciones se aplican en orden; nunca se edita una ya publicada, se agrega otra al final. */
const MIGRATIONS: Migration[] = [migration1, migration2, migration3];

/** Versión del esquema que deja `migrate`. */
export const SCHEMA_VERSION = MIGRATIONS.length;

/**
 * Deja la base en la última versión del esquema. Se llama cada vez que se abre la base.
 * `target` sirve solo en las pruebas, para armar una base de una versión anterior.
 */
export async function migrate(db: Db, target: number = SCHEMA_VERSION): Promise<void> {
  // Las llaves foráneas (y sus borrados en cascada) se activan por conexión.
  await db.execAsync('PRAGMA foreign_keys = ON');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;

  if (version === 0) {
    try {
      await db.execAsync("PRAGMA journal_mode = 'wal'");
    } catch {
      // Algunas plataformas (base en memoria, web) no admiten WAL; no es necesario para funcionar.
    }
  }

  while (version < Math.min(target, MIGRATIONS.length)) {
    const migration = MIGRATIONS[version];
    await db.withTransactionAsync(() => migration(db));
    version += 1;
    await db.execAsync(`PRAGMA user_version = ${version}`);
  }
}
