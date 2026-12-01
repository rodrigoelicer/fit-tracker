/**
 * La sesión en curso: iniciar, precargar series desde la última vez, confirmar series,
 * terminar y rutinas derivadas del historial.
 */
import { toIsoDate } from '@/domain/dates';

import type { Db, SqlValue } from './database';
import {
  addSet,
  addWorkoutExercise,
  createWorkout,
  deleteWorkout,
  getSetting,
  getWorkout,
  getWorkoutDetail,
  listWorkoutDetails,
  setSetting,
  updateSet,
  updateWorkout,
} from './repo';
import type { SetValues, WorkoutDetail } from './types';

const ACTIVE_ERROR = 'A workout is already in progress';

/** Ajuste donde se guarda cómo estaba una sesión terminada antes de abrirla para editarla. */
const EDIT_SNAPSHOT_KEY = 'edit_snapshot';

type Row = Record<string, SqlValue>;

interface EditSnapshot {
  workoutId: number;
  workout: Row;
  exercises: Row[];
  sets: Row[];
}

const SNAPSHOT_EXERCISE_COLUMNS = ['id', 'workout_id', 'exercise_id', 'position', 'label', 'difficulty'];
const SNAPSHOT_SET_COLUMNS = [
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
];

async function readEditSnapshot(db: Db, workoutId: number): Promise<EditSnapshot | null> {
  const raw = await getSetting(db, EDIT_SNAPSHOT_KEY);
  if (!raw) return null;
  try {
    const snapshot = JSON.parse(raw) as EditSnapshot;
    return snapshot.workoutId === workoutId ? snapshot : null;
  } catch {
    return null;
  }
}

async function saveEditSnapshot(db: Db, workoutId: number): Promise<void> {
  const workout = await db.getFirstAsync<Row>(
    'SELECT title, note, started_at, finished_at FROM workouts WHERE id = ?',
    [workoutId],
  );
  if (!workout) return;
  const exercises = await db.getAllAsync<Row>(
    `SELECT ${SNAPSHOT_EXERCISE_COLUMNS.join(', ')} FROM workout_exercises WHERE workout_id = ? ORDER BY id`,
    [workoutId],
  );
  const sets = await db.getAllAsync<Row>(
    `SELECT ${SNAPSHOT_SET_COLUMNS.map((column) => `s.${column}`).join(', ')}
       FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
      WHERE we.workout_id = ? ORDER BY s.id`,
    [workoutId],
  );
  const snapshot: EditSnapshot = { workoutId, workout, exercises, sets };
  await setSetting(db, EDIT_SNAPSHOT_KEY, JSON.stringify(snapshot));
}

/** true si la sesión en curso es una sesión ya terminada que se abrió para editarla. */
export async function isEditingWorkout(db: Db, workoutId: number): Promise<boolean> {
  return (await readEditSnapshot(db, workoutId)) !== null;
}

/**
 * Descarta la sesión en curso. Una sesión nueva se borra. Una sesión ya terminada que se abrió
 * para editar vuelve a quedar exactamente como estaba: se descartan los cambios, no la sesión.
 */
export async function discardWorkout(db: Db, workoutId: number): Promise<'deleted' | 'restored'> {
  const snapshot = await readEditSnapshot(db, workoutId);
  if (!snapshot) {
    await deleteWorkout(db, workoutId);
    return 'deleted';
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM sets WHERE workout_exercise_id IN
         (SELECT id FROM workout_exercises WHERE workout_id = ?)`,
      [workoutId],
    );
    await db.runAsync('DELETE FROM workout_exercises WHERE workout_id = ?', [workoutId]);
    const insert = async (table: string, columns: string[], row: Row) =>
      db.runAsync(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        columns.map((column) => row[column] ?? null),
      );
    for (const row of snapshot.exercises) await insert('workout_exercises', SNAPSHOT_EXERCISE_COLUMNS, row);
    for (const row of snapshot.sets) await insert('sets', SNAPSHOT_SET_COLUMNS, row);
    const { title, note, started_at: startedAt, finished_at: finishedAt } = snapshot.workout;
    await db.runAsync(
      'UPDATE workouts SET title = ?, note = ?, started_at = ?, finished_at = ? WHERE id = ?',
      [title ?? null, note ?? null, startedAt ?? null, finishedAt ?? null, workoutId],
    );
    await setSetting(db, EDIT_SNAPSHOT_KEY, null);
  });
  return 'restored';
}

async function activeWorkoutId(db: Db): Promise<number | null> {
  const row = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM workouts WHERE finished_at IS NULL ORDER BY date DESC, id DESC LIMIT 1',
  );
  return row?.id ?? null;
}

/** La sesión en curso más reciente (sin `finished_at`), o null. */
export async function getActiveWorkout(db: Db): Promise<WorkoutDetail | null> {
  const id = await activeWorkoutId(db);
  return id === null ? null : getWorkoutDetail(db, id);
}

/**
 * Valores de las series hechas la última vez que se entrenó el ejercicio (sesión más reciente
 * distinta de `excludeWorkoutId`), en orden. `[]` si nunca se hizo.
 */
export async function lastPerformedSets(
  db: Db,
  exerciseId: number,
  excludeWorkoutId?: number,
): Promise<SetValues[]> {
  const params: (number | null)[] = [exerciseId];
  let exclude = '';
  if (excludeWorkoutId !== undefined) {
    exclude = 'AND w.id <> ?';
    params.push(excludeWorkoutId);
  }
  const latest = await db.getFirstAsync<{ id: number }>(
    `SELECT w.id AS id
     FROM workouts w
     JOIN workout_exercises we ON we.workout_id = w.id
     JOIN sets s ON s.workout_exercise_id = we.id
     WHERE we.exercise_id = ? AND s.done = 1 ${exclude}
     ORDER BY w.date DESC, w.id DESC
     LIMIT 1`,
    params,
  );
  if (!latest) return [];
  const rows = await db.getAllAsync<{
    weightKg: number | null;
    reps: number | null;
    bandReps: number | null;
    durationS: number | null;
    distanceKm: number | null;
  }>(
    `SELECT s.weight_kg AS weightKg, s.reps AS reps, s.band_reps AS bandReps,
            s.duration_s AS durationS, s.distance_km AS distanceKm
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     WHERE we.workout_id = ? AND we.exercise_id = ? AND s.done = 1
     ORDER BY we.position, we.id, s.position, s.id`,
    [latest.id, exerciseId],
  );
  return rows;
}

/** Agrega el ejercicio con series planificadas copiadas de la última vez (o una vacía). */
export async function addExerciseToWorkout(
  db: Db,
  workoutId: number,
  exerciseId: number,
): Promise<number> {
  const previous = await lastPerformedSets(db, exerciseId, workoutId);
  const workoutExerciseId = await addWorkoutExercise(db, workoutId, exerciseId);
  if (previous.length === 0) {
    await addSet(db, workoutExerciseId, {}, { done: false });
  } else {
    for (const values of previous) {
      await addSet(db, workoutExerciseId, values, { done: false });
    }
  }
  return workoutExerciseId;
}

/** Agrega una serie planificada copiando la última serie del ejercicio (hecha o planificada). */
export async function addPlannedSet(db: Db, workoutExerciseId: number): Promise<number> {
  const last = await db.getFirstAsync<{
    weightKg: number | null;
    reps: number | null;
    bandReps: number | null;
    durationS: number | null;
    distanceKm: number | null;
  }>(
    `SELECT weight_kg AS weightKg, reps, band_reps AS bandReps, duration_s AS durationS,
            distance_km AS distanceKm
     FROM sets WHERE workout_exercise_id = ? ORDER BY position DESC, id DESC LIMIT 1`,
    [workoutExerciseId],
  );
  return addSet(db, workoutExerciseId, last ?? {}, { done: false });
}

export async function completeSet(
  db: Db,
  setId: number,
  values: SetValues,
  now: Date = new Date(),
): Promise<void> {
  await updateSet(db, setId, {
    weightKg: values.weightKg ?? null,
    reps: values.reps ?? null,
    bandReps: values.bandReps ?? null,
    durationS: values.durationS ?? null,
    distanceKm: values.distanceKm ?? null,
    done: true,
    doneAt: now.toISOString(),
  });
}

export async function uncompleteSet(db: Db, setId: number): Promise<void> {
  await updateSet(db, setId, { done: false, doneAt: null });
}

export interface StartOptions {
  /** Fecha de la sesión, 'YYYY-MM-DD'. Por defecto hoy. */
  date?: string;
  /** Repite el título y la lista de ejercicios de otra sesión. */
  fromWorkoutId?: number;
  exerciseIds?: number[];
  now?: Date;
}

export async function startWorkout(db: Db, options: StartOptions = {}): Promise<number> {
  if ((await activeWorkoutId(db)) !== null) throw new Error(ACTIVE_ERROR);
  const now = options.now ?? new Date();
  let workoutId = 0;
  await db.withTransactionAsync(async () => {
    let title: string | null = null;
    const exerciseIds: number[] = [];
    if (options.fromWorkoutId !== undefined) {
      const source = await getWorkoutDetail(db, options.fromWorkoutId);
      if (source) {
        title = source.title;
        exerciseIds.push(...source.exercises.map((exercise) => exercise.exerciseId));
      }
    }
    exerciseIds.push(...(options.exerciseIds ?? []));
    workoutId = await createWorkout(db, {
      date: options.date ?? toIsoDate(now),
      title,
      startedAt: now.toISOString(),
      source: 'app',
    });
    for (const exerciseId of exerciseIds) {
      await addExerciseToWorkout(db, workoutId, exerciseId);
    }
  });
  return workoutId;
}

/**
 * Termina la sesión: descarta las series planificadas y los ejercicios sin series. Si no queda
 * nada (ni ejercicios, ni título, ni nota) borra la sesión.
 */
export async function finishWorkout(
  db: Db,
  workoutId: number,
  now: Date = new Date(),
): Promise<'finished' | 'discarded'> {
  let result: 'finished' | 'discarded' = 'finished';
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM sets WHERE done = 0 AND workout_exercise_id IN
         (SELECT id FROM workout_exercises WHERE workout_id = ?)`,
      [workoutId],
    );
    await db.runAsync(
      `DELETE FROM workout_exercises WHERE workout_id = ?
         AND id NOT IN (SELECT workout_exercise_id FROM sets)`,
      [workoutId],
    );
    const remaining = await db.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM workout_exercises WHERE workout_id = ?',
      [workoutId],
    );
    const workout = await getWorkout(db, workoutId);
    const empty =
      (remaining?.n ?? 0) === 0 && !workout?.title?.trim() && !workout?.note?.trim();
    // Al guardar una edición la sesión conserva la hora en que terminó originalmente.
    const snapshot = await readEditSnapshot(db, workoutId);
    const finishedBefore = snapshot?.workout.finished_at;
    if (empty) {
      await deleteWorkout(db, workoutId);
      result = 'discarded';
    } else {
      await updateWorkout(db, workoutId, {
        finishedAt: typeof finishedBefore === 'string' ? finishedBefore : now.toISOString(),
      });
    }
    if (snapshot) await setSetting(db, EDIT_SNAPSHOT_KEY, null);
  });
  return result;
}

/** Vuelve a abrir una sesión terminada para editarla. */
export async function reopenWorkout(db: Db, workoutId: number): Promise<void> {
  const active = await activeWorkoutId(db);
  if (active !== null && active !== workoutId) throw new Error(ACTIVE_ERROR);
  // Si ya está en curso no hay nada que reabrir (ni una versión terminada que guardar).
  if (active === workoutId) return;
  await db.withTransactionAsync(async () => {
    await saveEditSnapshot(db, workoutId);
    await updateWorkout(db, workoutId, { finishedAt: null });
  });
}

export interface Routine {
  /** Ids de ejercicios ordenados y unidos con '-'. */
  key: string;
  exerciseIds: number[];
  exerciseNames: string[];
  title: string | null;
  lastWorkoutId: number;
  lastDate: string;
  timesDone: number;
}

/** Rutinas derivadas del historial: sesiones terminadas agrupadas por su conjunto de ejercicios. */
export async function listRoutines(db: Db, limit = 6): Promise<Routine[]> {
  const workouts = await listWorkoutDetails(db, { finishedOnly: true });
  const byKey = new Map<string, Routine>();
  for (const workout of workouts) {
    if (workout.exercises.length === 0) continue;
    const unique = new Map<number, string>();
    for (const entry of workout.exercises) {
      if (!unique.has(entry.exerciseId)) unique.set(entry.exerciseId, entry.exercise.name);
    }
    const key = [...unique.keys()].sort((a, b) => a - b).join('-');
    const existing = byKey.get(key);
    if (existing) {
      existing.timesDone += 1;
      continue;
    }
    // Llegan de la más reciente a la más antigua: la primera de cada grupo es la última.
    byKey.set(key, {
      key,
      exerciseIds: [...unique.keys()],
      exerciseNames: [...unique.values()],
      title: workout.title,
      lastWorkoutId: workout.id,
      lastDate: workout.date,
      timesDone: 1,
    });
  }
  return [...byKey.values()]
    .sort((a, b) =>
      a.lastDate === b.lastDate ? b.lastWorkoutId - a.lastWorkoutId : a.lastDate < b.lastDate ? 1 : -1,
    )
    .slice(0, limit);
}
