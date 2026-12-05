/** Estadísticas. Todo cuenta solo series hechas (`done = 1`). */
import { addMonths, daysInMonth, endOfMonth, monthKey, startOfMonth } from '@/domain/dates';

import type { Db } from './database';
import { listExercises } from './repo';
import type { Exercise, SetValues } from './types';

export interface DateRange {
  /** Inclusive. */
  from: string;
  to: string;
}

export type ComparisonUnit = 'días' | 'kg' | 'reps' | 'km' | 'min';

export interface ComparisonLine {
  key: string;
  label: string;
  unit: ComparisonUnit;
  current: number;
  previous: number;
}

export interface MonthComparison {
  /** 'YYYY-MM' */
  month: string;
  current: DateRange;
  previous: DateRange;
  /** true cuando el mes mostrado es el mes de hoy (se compara hasta el mismo día). */
  partial: boolean;
  lines: ComparisonLine[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Rangos justos para comparar: mes en curso hasta hoy contra el mes anterior hasta el mismo día. */
export function comparisonRanges(
  monthIso: string,
  today: string,
): { current: DateRange; previous: DateRange; partial: boolean } {
  const previousStart = startOfMonth(addMonths(monthIso, -1));
  if (monthKey(monthIso) === monthKey(today)) {
    const day = Number(today.slice(8, 10));
    const previousDays = daysInMonth(previousStart);
    const previousEnd = `${previousStart.slice(0, 7)}-${String(Math.min(day, previousDays)).padStart(2, '0')}`;
    return {
      current: { from: startOfMonth(today), to: today },
      previous: { from: previousStart, to: previousEnd },
      partial: true,
    };
  }
  return {
    current: { from: startOfMonth(monthIso), to: endOfMonth(monthIso) },
    previous: { from: previousStart, to: endOfMonth(previousStart) },
    partial: false,
  };
}

interface ExerciseTotals {
  exercise: Exercise;
  workouts: number;
  reps: number;
  distanceKm: number;
  durationS: number;
}

interface RangeTotals {
  days: number;
  volume: number;
  byExercise: Map<number, ExerciseTotals>;
}

async function totalsForRange(db: Db, range: DateRange): Promise<RangeTotals> {
  const params = [range.from, range.to];
  const days = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(DISTINCT w.date) AS n FROM workouts w
     WHERE w.date >= ? AND w.date <= ?
       AND (w.finished_at IS NOT NULL OR EXISTS (
         SELECT 1 FROM workout_exercises we JOIN sets s ON s.workout_exercise_id = we.id
         WHERE we.workout_id = w.id AND s.done = 1))`,
    params,
  );
  // Solo ejercicios con peso (mancuernas): el peso agregado a unas pull ups no es volumen.
  const volume = await db.getFirstAsync<{ v: number | null }>(
    `SELECT SUM(s.weight_kg * s.reps) AS v
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     JOIN exercises e ON e.id = we.exercise_id
     WHERE s.done = 1 AND e.uses_weight = 1 AND s.weight_kg IS NOT NULL AND s.reps IS NOT NULL
       AND w.date >= ? AND w.date <= ?`,
    params,
  );
  const rows = await db.getAllAsync<{
    id: number;
    name: string;
    kind: Exercise['kind'];
    category: Exercise['category'];
    usesWeight: number;
    usesBand: number;
    restSeconds: number;
    workouts: number;
    reps: number | null;
    distance: number | null;
    duration: number | null;
  }>(
    `SELECT e.id AS id, e.name AS name, e.kind AS kind, e.category AS category,
            e.uses_weight AS usesWeight, e.uses_band AS usesBand, e.rest_seconds AS restSeconds,
            COUNT(DISTINCT w.id) AS workouts, SUM(s.reps) AS reps,
            SUM(s.distance_km) AS distance, SUM(s.duration_s) AS duration
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     JOIN exercises e ON e.id = we.exercise_id
     WHERE s.done = 1 AND w.date >= ? AND w.date <= ?
     GROUP BY e.id`,
    params,
  );
  const byExercise = new Map<number, ExerciseTotals>();
  for (const row of rows) {
    const { workouts, reps, distance, duration, ...exerciseRow } = row;
    byExercise.set(row.id, {
      exercise: { ...exerciseRow, usesWeight: !!row.usesWeight, usesBand: !!row.usesBand },
      workouts,
      reps: reps ?? 0,
      distanceKm: distance ?? 0,
      durationS: duration ?? 0,
    });
  }
  return { days: days?.n ?? 0, volume: volume?.v ?? 0, byExercise };
}

function byName(a: Exercise, b: Exercise): number {
  return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
}

export async function getMonthComparison(
  db: Db,
  monthIso: string,
  today: string,
): Promise<MonthComparison> {
  const { current, previous, partial } = comparisonRanges(monthIso, today);
  const cur = await totalsForRange(db, current);
  const prev = await totalsForRange(db, previous);

  // Orden de la tabla: días, cardio (lo que más se mira después de los días), volumen y las reps
  // de los ejercicios con el peso del cuerpo.
  const daysLine: ComparisonLine = {
    key: 'days',
    label: 'Days trained',
    unit: 'días',
    current: cur.days,
    previous: prev.days,
  };
  const volumeLines: ComparisonLine[] = [];
  const repLines: ComparisonLine[] = [];
  const cardioLines: ComparisonLine[] = [];

  if (cur.volume > 0 || prev.volume > 0) {
    volumeLines.push({
      key: 'volume',
      label: 'Volume lifted',
      unit: 'kg',
      current: round2(cur.volume),
      previous: round2(prev.volume),
    });
  }

  const exercises = new Map<number, Exercise>();
  for (const totals of [cur, prev]) {
    for (const [id, entry] of totals.byExercise) exercises.set(id, entry.exercise);
  }
  const get = (totals: RangeTotals, id: number) => totals.byExercise.get(id);

  const bodyweight = [...exercises.values()]
    .filter((exercise) => exercise.kind === 'strength' && !exercise.usesWeight)
    .map((exercise) => ({
      exercise,
      workouts: (get(cur, exercise.id)?.workouts ?? 0) + (get(prev, exercise.id)?.workouts ?? 0),
    }))
    .sort((a, b) => b.workouts - a.workouts || byName(a.exercise, b.exercise))
    .slice(0, 2);
  // Con banda o sin ella, la línea suma solo las repeticiones sin ayuda.
  for (const { exercise } of bodyweight) {
    repLines.push({
      key: `reps:${exercise.id}`,
      label: exercise.name,
      unit: 'reps',
      current: get(cur, exercise.id)?.reps ?? 0,
      previous: get(prev, exercise.id)?.reps ?? 0,
    });
  }

  const cardio = [...exercises.values()].filter((exercise) => exercise.kind === 'cardio').sort(byName);
  for (const exercise of cardio) {
    const c = get(cur, exercise.id);
    const p = get(prev, exercise.id);
    const distCur = c?.distanceKm ?? 0;
    const distPrev = p?.distanceKm ?? 0;
    if (distCur > 0 || distPrev > 0) {
      cardioLines.push({
        key: `km:${exercise.id}`,
        label: exercise.name,
        unit: 'km',
        current: round2(distCur),
        previous: round2(distPrev),
      });
    } else if ((c?.durationS ?? 0) > 0 || (p?.durationS ?? 0) > 0) {
      cardioLines.push({
        key: `min:${exercise.id}`,
        label: exercise.name,
        unit: 'min',
        current: Math.round((c?.durationS ?? 0) / 60),
        previous: Math.round((p?.durationS ?? 0) / 60),
      });
    }
  }

  const lines = [daysLine, ...cardioLines, ...volumeLines, ...repLines];
  return { month: monthKey(monthIso), current, previous, partial, lines };
}

export interface ExerciseSessionPoint {
  workoutId: number;
  date: string;
  label: string | null;
  /** Series hechas. */
  sets: number;
  topWeightKg: number | null;
  /** Σ peso × repeticiones. */
  volumeKg: number;
  /** Σ repeticiones sin ayuda. */
  reps: number;
  bandReps: number;
  bestReps: number | null;
  bestDurationS: number | null;
  totalDurationS: number;
  distanceKm: number;
  /** Duración total / distancia total, cuando ambas son mayores que 0. */
  paceSPerKm: number | null;
}

/** Un punto por sesión con al menos una serie hecha del ejercicio, de la más antigua a la más nueva. */
export async function getExerciseSeries(
  db: Db,
  exerciseId: number,
): Promise<ExerciseSessionPoint[]> {
  const rows = await db.getAllAsync<{
    workoutId: number;
    date: string;
    label: string | null;
    weightKg: number | null;
    reps: number | null;
    bandReps: number | null;
    durationS: number | null;
    distanceKm: number | null;
  }>(
    `SELECT w.id AS workoutId, w.date AS date, we.label AS label, s.weight_kg AS weightKg,
            s.reps AS reps, s.band_reps AS bandReps, s.duration_s AS durationS,
            s.distance_km AS distanceKm
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND s.done = 1
     ORDER BY w.date, w.id, we.position, we.id, s.position, s.id`,
    [exerciseId],
  );

  const points: ExerciseSessionPoint[] = [];
  let point: ExerciseSessionPoint | null = null;
  for (const row of rows) {
    if (!point || point.workoutId !== row.workoutId) {
      point = {
        workoutId: row.workoutId,
        date: row.date,
        label: null,
        sets: 0,
        topWeightKg: null,
        volumeKg: 0,
        reps: 0,
        bandReps: 0,
        bestReps: null,
        bestDurationS: null,
        totalDurationS: 0,
        distanceKm: 0,
        paceSPerKm: null,
      };
      points.push(point);
    }
    point.label ??= row.label;
    point.sets += 1;
    if (row.weightKg !== null) {
      point.topWeightKg = Math.max(point.topWeightKg ?? row.weightKg, row.weightKg);
      if (row.reps !== null) point.volumeKg += row.weightKg * row.reps;
    }
    if (row.reps !== null) {
      point.reps += row.reps;
      point.bestReps = Math.max(point.bestReps ?? row.reps, row.reps);
    }
    point.bandReps += row.bandReps ?? 0;
    if (row.durationS !== null) {
      point.totalDurationS += row.durationS;
      point.bestDurationS = Math.max(point.bestDurationS ?? row.durationS, row.durationS);
    }
    point.distanceKm += row.distanceKm ?? 0;
  }
  for (const p of points) {
    p.volumeKg = round2(p.volumeKg);
    p.distanceKm = round2(p.distanceKm);
    p.paceSPerKm = p.totalDurationS > 0 && p.distanceKm > 0 ? p.totalDurationS / p.distanceKm : null;
  }
  return points;
}

export interface ExerciseSummary {
  exercise: Exercise;
  sessions: number;
  lastDate: string | null;
}

export type ExerciseSummaryOrder = 'recent' | 'name';

/**
 * Todos los ejercicios con sus sesiones y la última fecha. Con `recent` (el orden por omisión, el
 * del selector de ejercicios) van primero los que tienen historial, el más reciente primero, y luego
 * el resto por nombre. Con `name` (la pestaña de ejercicios) van todos por nombre, sin distinguir
 * mayúsculas.
 */
export async function listExerciseSummaries(
  db: Db,
  order: ExerciseSummaryOrder = 'recent',
): Promise<ExerciseSummary[]> {
  const exercises = await listExercises(db);
  const rows = await db.getAllAsync<{ exerciseId: number; sessions: number; lastDate: string }>(
    `SELECT we.exercise_id AS exerciseId, COUNT(DISTINCT w.id) AS sessions, MAX(w.date) AS lastDate
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE s.done = 1
     GROUP BY we.exercise_id`,
  );
  const history = new Map(rows.map((row) => [row.exerciseId, row]));
  const summaries = exercises.map((exercise) => ({
    exercise,
    sessions: history.get(exercise.id)?.sessions ?? 0,
    lastDate: history.get(exercise.id)?.lastDate ?? null,
  }));
  if (order === 'name') return summaries.sort((a, b) => byName(a.exercise, b.exercise));
  return summaries.sort((a, b) => {
    if (a.lastDate && b.lastDate) {
      if (a.lastDate !== b.lastDate) return a.lastDate < b.lastDate ? 1 : -1;
      return byName(a.exercise, b.exercise);
    }
    if (a.lastDate) return -1;
    if (b.lastDate) return 1;
    return byName(a.exercise, b.exercise);
  });
}

/**
 * Las series hechas de un ejercicio, agrupadas por sesión (id del entrenamiento), en el orden en
 * que se hicieron. Con esto la lista de sesiones de un ejercicio las resume con `summarizeSets`.
 */
export async function getExerciseSessionSets(
  db: Db,
  exerciseId: number,
): Promise<Map<number, SetValues[]>> {
  const rows = await db.getAllAsync<{
    workoutId: number;
    weightKg: number | null;
    reps: number | null;
    bandReps: number | null;
    durationS: number | null;
    distanceKm: number | null;
  }>(
    `SELECT w.id AS workoutId, s.weight_kg AS weightKg, s.reps AS reps, s.band_reps AS bandReps,
            s.duration_s AS durationS, s.distance_km AS distanceKm
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND s.done = 1
     ORDER BY w.date, w.id, we.position, we.id, s.position, s.id`,
    [exerciseId],
  );
  const sessions = new Map<number, SetValues[]>();
  for (const { workoutId, ...values } of rows) {
    const list = sessions.get(workoutId) ?? [];
    list.push(values);
    sessions.set(workoutId, list);
  }
  return sessions;
}

/** Lo mejor de la última sesión de un ejercicio, en crudo: la pantalla elige qué número mostrar. */
export interface LastSessionValues {
  date: string;
  topWeightKg: number | null;
  /** Mejor serie en repeticiones sin ayuda (las de banda no entran). */
  bestReps: number | null;
  bestDurationS: number | null;
  distanceKm: number;
  totalDurationS: number;
}

/**
 * La última sesión (con series hechas) de cada ejercicio con historial, en una sola consulta para
 * que la lista de ejercicios no haga una por fila. La última es la de fecha más alta y, a igual
 * fecha, la de id más alto. Los ejercicios sin historial no aparecen.
 */
export async function getLastSessionValues(db: Db): Promise<Map<number, LastSessionValues>> {
  const rows = await db.getAllAsync<{
    exerciseId: number;
    date: string;
    topWeightKg: number | null;
    bestReps: number | null;
    bestDurationS: number | null;
    distanceKm: number | null;
    totalDurationS: number | null;
  }>(
    `WITH done AS (
       SELECT we.exercise_id AS exerciseId, w.id AS workoutId, w.date AS date,
              s.weight_kg AS weightKg, s.reps AS reps, s.duration_s AS durationS,
              s.distance_km AS distanceKm
       FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       JOIN workouts w ON w.id = we.workout_id
       WHERE s.done = 1
     ),
     latest AS (
       SELECT exerciseId, workoutId FROM (
         SELECT exerciseId, workoutId,
                ROW_NUMBER() OVER (PARTITION BY exerciseId ORDER BY date DESC, workoutId DESC) AS n
         FROM (SELECT DISTINCT exerciseId, workoutId, date FROM done)
       ) WHERE n = 1
     )
     SELECT d.exerciseId AS exerciseId, MAX(d.date) AS date, MAX(d.weightKg) AS topWeightKg,
            MAX(d.reps) AS bestReps, MAX(d.durationS) AS bestDurationS,
            SUM(d.distanceKm) AS distanceKm, SUM(d.durationS) AS totalDurationS
     FROM done d
     JOIN latest l ON l.exerciseId = d.exerciseId AND l.workoutId = d.workoutId
     GROUP BY d.exerciseId`,
  );
  return new Map(
    rows.map((row) => [
      row.exerciseId,
      {
        date: row.date,
        topWeightKg: row.topWeightKg,
        bestReps: row.bestReps,
        bestDurationS: row.bestDurationS,
        distanceKm: round2(row.distanceKm ?? 0),
        totalDurationS: row.totalDurationS ?? 0,
      },
    ]),
  );
}
