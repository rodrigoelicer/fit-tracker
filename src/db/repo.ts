/**
 * Acceso básico a datos: leer y escribir ejercicios, sesiones, series, notas y ajustes.
 * La lógica de más alto nivel (sesión en curso, estadísticas) vive en otros archivos de `src/db`.
 */
import type { Db, SqlValue } from './database';
import type {
  DayNote,
  Exercise,
  ExerciseCategory,
  ExerciseKind,
  SetRow,
  SetValues,
  Workout,
  WorkoutDetail,
  WorkoutExerciseDetail,
  WorkoutSource,
} from './types';

// ---------------------------------------------------------------------------
// Utilidades

function nowIso(): string {
  return new Date().toISOString();
}

/** Arma un `SET a = ?, b = ?` solo con las columnas cuyo valor no es `undefined`. */
function buildUpdate(columns: Record<string, SqlValue | undefined>) {
  const names: string[] = [];
  const params: SqlValue[] = [];
  for (const [name, value] of Object.entries(columns)) {
    if (value === undefined) continue;
    names.push(`${name} = ?`);
    params.push(value);
  }
  return names.length ? { clause: names.join(', '), params } : null;
}

function boolToSql(value: boolean | undefined): number | undefined {
  return value === undefined ? undefined : value ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Ejercicios

const EXERCISE_COLS = `e.id AS id, e.name AS name, e.kind AS kind, e.category AS category,
  e.uses_weight AS usesWeight, e.uses_band AS usesBand, e.rest_seconds AS restSeconds`;

interface ExerciseDbRow {
  id: number;
  name: string;
  kind: ExerciseKind;
  category: ExerciseCategory;
  usesWeight: number;
  usesBand: number;
  restSeconds: number;
}

function toExercise(row: ExerciseDbRow): Exercise {
  return { ...row, usesWeight: !!row.usesWeight, usesBand: !!row.usesBand };
}

export async function listExercises(db: Db): Promise<Exercise[]> {
  const rows = await db.getAllAsync<ExerciseDbRow>(
    `SELECT ${EXERCISE_COLS} FROM exercises e ORDER BY e.name COLLATE NOCASE`,
  );
  return rows.map(toExercise);
}

export async function getExercise(db: Db, id: number): Promise<Exercise | null> {
  const row = await db.getFirstAsync<ExerciseDbRow>(
    `SELECT ${EXERCISE_COLS} FROM exercises e WHERE e.id = ?`,
    [id],
  );
  return row ? toExercise(row) : null;
}

/** Busca por nombre exacto, sin distinguir mayúsculas. */
export async function findExerciseByName(db: Db, name: string): Promise<Exercise | null> {
  const row = await db.getFirstAsync<ExerciseDbRow>(
    `SELECT ${EXERCISE_COLS} FROM exercises e WHERE e.name = ? COLLATE NOCASE`,
    [name.trim()],
  );
  return row ? toExercise(row) : null;
}

export interface NewExercise {
  name: string;
  kind: ExerciseKind;
  category: ExerciseCategory;
  usesWeight?: boolean;
  usesBand?: boolean;
  restSeconds?: number;
}

export async function createExercise(db: Db, input: NewExercise): Promise<Exercise> {
  const result = await db.runAsync(
    `INSERT INTO exercises (name, kind, category, uses_weight, uses_band, rest_seconds)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      input.name.trim(),
      input.kind,
      input.category,
      input.usesWeight ? 1 : 0,
      input.usesBand ? 1 : 0,
      input.restSeconds ?? 150,
    ],
  );
  const created = await getExercise(db, result.lastInsertRowId);
  if (!created) throw new Error('No se pudo crear el ejercicio');
  return created;
}

export async function updateExercise(
  db: Db,
  id: number,
  patch: Partial<NewExercise>,
): Promise<void> {
  const update = buildUpdate({
    name: patch.name?.trim(),
    kind: patch.kind,
    category: patch.category,
    uses_weight: boolToSql(patch.usesWeight),
    uses_band: boolToSql(patch.usesBand),
    rest_seconds: patch.restSeconds,
  });
  if (!update) return;
  await db.runAsync(`UPDATE exercises SET ${update.clause} WHERE id = ?`, [...update.params, id]);
}

export const REST_SECONDS_MAX = 600;

/**
 * Suma (o resta) segundos al descanso del ejercicio, entre 0 y 10 minutos. Se hace en una sola
 * sentencia para que varios toques seguidos no se pisen entre sí con un valor viejo.
 */
export async function adjustExerciseRest(db: Db, id: number, deltaSeconds: number): Promise<void> {
  await db.runAsync(
    'UPDATE exercises SET rest_seconds = MIN(?, MAX(0, rest_seconds + ?)) WHERE id = ?',
    [REST_SECONDS_MAX, deltaSeconds, id],
  );
}

// ---------------------------------------------------------------------------
// Sesiones (workouts)

const WORKOUT_COLS = `w.id AS id, w.date AS date, w.title AS title, w.note AS note,
  w.started_at AS startedAt, w.finished_at AS finishedAt, w.source AS source`;

export interface NewWorkout {
  date: string;
  title?: string | null;
  note?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  source?: WorkoutSource;
}

export async function createWorkout(db: Db, input: NewWorkout): Promise<number> {
  const result = await db.runAsync(
    `INSERT INTO workouts (date, title, note, started_at, finished_at, source)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      input.date,
      input.title ?? null,
      input.note ?? null,
      input.startedAt ?? null,
      input.finishedAt ?? null,
      input.source ?? 'app',
    ],
  );
  return result.lastInsertRowId;
}

export async function updateWorkout(db: Db, id: number, patch: Partial<NewWorkout>): Promise<void> {
  const update = buildUpdate({
    date: patch.date,
    title: patch.title,
    note: patch.note,
    started_at: patch.startedAt,
    finished_at: patch.finishedAt,
    source: patch.source,
  });
  if (!update) return;
  await db.runAsync(`UPDATE workouts SET ${update.clause} WHERE id = ?`, [...update.params, id]);
}

/** Borra la sesión con sus ejercicios y series (en cascada). */
export async function deleteWorkout(db: Db, id: number): Promise<void> {
  await db.runAsync('DELETE FROM workouts WHERE id = ?', [id]);
}

export async function getWorkout(db: Db, id: number): Promise<Workout | null> {
  return db.getFirstAsync<Workout>(`SELECT ${WORKOUT_COLS} FROM workouts w WHERE w.id = ?`, [id]);
}

/** Fechas ('YYYY-MM-DD') que ya tienen al menos una sesión. */
export async function listWorkoutDates(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ date: string }>(
    'SELECT DISTINCT date FROM workouts ORDER BY date',
  );
  return rows.map((row) => row.date);
}

interface WorkoutExerciseDbRow extends ExerciseDbRow {
  weId: number;
  workoutId: number;
  position: number;
  label: string | null;
  difficulty: number | null;
}

interface SetDbRow extends Omit<SetRow, 'done'> {
  done: number;
}

const SET_COLS = `s.id AS id, s.workout_exercise_id AS workoutExerciseId, s.position AS position,
  s.weight_kg AS weightKg, s.reps AS reps, s.band_reps AS bandReps, s.duration_s AS durationS,
  s.distance_km AS distanceKm, s.done AS done, s.done_at AS doneAt`;

function toSet(row: SetDbRow): SetRow {
  return { ...row, done: !!row.done };
}

async function loadWorkoutDetails(
  db: Db,
  where: string,
  params: SqlValue[],
): Promise<WorkoutDetail[]> {
  const workouts = await db.getAllAsync<Workout>(
    `SELECT ${WORKOUT_COLS} FROM workouts w ${where} ORDER BY w.date DESC, w.id DESC`,
    params,
  );
  if (workouts.length === 0) return [];

  const exerciseRows = await db.getAllAsync<WorkoutExerciseDbRow>(
    `SELECT we.id AS weId, we.workout_id AS workoutId, we.position AS position, we.label AS label,
            we.difficulty AS difficulty, ${EXERCISE_COLS}
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     JOIN workouts w ON w.id = we.workout_id
     ${where}
     ORDER BY we.workout_id, we.position, we.id`,
    params,
  );
  const setRows = await db.getAllAsync<SetDbRow>(
    `SELECT ${SET_COLS}
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     ${where}
     ORDER BY s.workout_exercise_id, s.position, s.id`,
    params,
  );

  const setsByWorkoutExercise = new Map<number, SetRow[]>();
  for (const row of setRows) {
    const list = setsByWorkoutExercise.get(row.workoutExerciseId) ?? [];
    list.push(toSet(row));
    setsByWorkoutExercise.set(row.workoutExerciseId, list);
  }

  const exercisesByWorkout = new Map<number, WorkoutExerciseDetail[]>();
  for (const row of exerciseRows) {
    const { weId, workoutId, position, label, difficulty, ...exerciseRow } = row;
    const list = exercisesByWorkout.get(workoutId) ?? [];
    list.push({
      id: weId,
      workoutId,
      exerciseId: exerciseRow.id,
      position,
      label,
      difficulty,
      exercise: toExercise(exerciseRow),
      sets: setsByWorkoutExercise.get(weId) ?? [],
    });
    exercisesByWorkout.set(workoutId, list);
  }

  return workouts.map((workout) => ({
    ...workout,
    exercises: exercisesByWorkout.get(workout.id) ?? [],
  }));
}

export async function getWorkoutDetail(db: Db, id: number): Promise<WorkoutDetail | null> {
  const [detail] = await loadWorkoutDetails(db, 'WHERE w.id = ?', [id]);
  return detail ?? null;
}

export interface WorkoutFilter {
  /** Fecha mínima inclusive, 'YYYY-MM-DD'. */
  from?: string;
  /** Fecha máxima inclusive, 'YYYY-MM-DD'. */
  to?: string;
  /** Deja fuera la sesión en curso. */
  finishedOnly?: boolean;
}

/** Sesiones con sus ejercicios y series, de la más reciente a la más antigua. */
export async function listWorkoutDetails(
  db: Db,
  filter: WorkoutFilter = {},
): Promise<WorkoutDetail[]> {
  const conditions: string[] = [];
  const params: SqlValue[] = [];
  if (filter.from) {
    conditions.push('w.date >= ?');
    params.push(filter.from);
  }
  if (filter.to) {
    conditions.push('w.date <= ?');
    params.push(filter.to);
  }
  if (filter.finishedOnly) conditions.push('w.finished_at IS NOT NULL');
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return loadWorkoutDetails(db, where, params);
}

// ---------------------------------------------------------------------------
// Ejercicios dentro de una sesión

/**
 * Agrega un ejercicio al final de la sesión. Devuelve el id de `workout_exercises`. La dificultad
 * (más de 0 y hasta 10) por ahora solo llega desde un archivo importado.
 */
export async function addWorkoutExercise(
  db: Db,
  workoutId: number,
  exerciseId: number,
  label: string | null = null,
  difficulty: number | null = null,
): Promise<number> {
  const row = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM workout_exercises WHERE workout_id = ?',
    [workoutId],
  );
  const result = await db.runAsync(
    `INSERT INTO workout_exercises (workout_id, exercise_id, position, label, difficulty)
     VALUES (?, ?, ?, ?, ?)`,
    [workoutId, exerciseId, row?.next ?? 0, label, difficulty],
  );
  return result.lastInsertRowId;
}

/** Quita el ejercicio de la sesión junto con sus series. */
export async function removeWorkoutExercise(db: Db, workoutExerciseId: number): Promise<void> {
  await db.runAsync('DELETE FROM workout_exercises WHERE id = ?', [workoutExerciseId]);
}

// ---------------------------------------------------------------------------
// Series

export interface SetOptions {
  /** Por defecto true (serie hecha). false = serie planificada. */
  done?: boolean;
  doneAt?: string | null;
}

/** Agrega una serie al final del ejercicio. Devuelve el id de la serie. */
export async function addSet(
  db: Db,
  workoutExerciseId: number,
  values: SetValues,
  options: SetOptions = {},
): Promise<number> {
  const done = options.done ?? true;
  const row = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM sets WHERE workout_exercise_id = ?',
    [workoutExerciseId],
  );
  const result = await db.runAsync(
    `INSERT INTO sets (workout_exercise_id, position, weight_kg, reps, band_reps, duration_s,
                       distance_km, done, done_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      workoutExerciseId,
      row?.next ?? 0,
      values.weightKg ?? null,
      values.reps ?? null,
      values.bandReps ?? null,
      values.durationS ?? null,
      values.distanceKm ?? null,
      done ? 1 : 0,
      options.doneAt ?? null,
    ],
  );
  return result.lastInsertRowId;
}

/** Cambia valores de una serie. Solo toca los campos presentes en `patch` (null borra el valor). */
export async function updateSet(
  db: Db,
  id: number,
  patch: SetValues & { done?: boolean; doneAt?: string | null },
): Promise<void> {
  const update = buildUpdate({
    weight_kg: patch.weightKg,
    reps: patch.reps,
    band_reps: patch.bandReps,
    duration_s: patch.durationS,
    distance_km: patch.distanceKm,
    done: boolToSql(patch.done),
    done_at: patch.doneAt,
  });
  if (!update) return;
  await db.runAsync(`UPDATE sets SET ${update.clause} WHERE id = ?`, [...update.params, id]);
}

export async function deleteSet(db: Db, id: number): Promise<void> {
  await db.runAsync('DELETE FROM sets WHERE id = ?', [id]);
}

// ---------------------------------------------------------------------------
// Notas por día

export async function addDayNote(db: Db, date: string, text: string): Promise<number> {
  const result = await db.runAsync('INSERT INTO day_notes (date, text) VALUES (?, ?)', [
    date,
    text.trim(),
  ]);
  return result.lastInsertRowId;
}

export async function listDayNotes(db: Db): Promise<DayNote[]> {
  return db.getAllAsync<DayNote>('SELECT id, date, text FROM day_notes ORDER BY date DESC, id DESC');
}

export async function deleteDayNote(db: Db, id: number): Promise<void> {
  await db.runAsync('DELETE FROM day_notes WHERE id = ?', [id]);
}

// ---------------------------------------------------------------------------
// Ajustes (pares clave/valor)

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string | null): Promise<void> {
  if (value === null) {
    await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
    return;
  }
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

export { nowIso };
