/**
 * Récords personales automáticos. Solo cuentan series hechas (`done = 1`); las reps con banda
 * nunca cuentan; el peso se compara tal como se anotó (por mancuerna). En los ejercicios con el
 * peso del cuerpo el récord es de reps (o de tiempo): el peso agregado no se mira.
 */
import { formatDistance, formatDuration, formatNumber, formatPace, formatWeight } from '@/domain/format';

import type { Db } from './database';
import type { Exercise, SetValues } from './types';

export type RecordMetric = 'weight' | 'reps' | 'duration' | 'distance' | 'pace';

export interface RecordEvent {
  workoutId: number;
  date: string;
  exerciseId: number;
  exerciseName: string;
  metric: RecordMetric;
  /** El nuevo mejor valor. */
  value: number;
  /** El mejor valor antes de esa sesión. */
  previous: number;
}

export interface ExerciseBests {
  weight: number | null;
  reps: number | null;
  duration: number | null;
  distance: number | null;
  /** Segundos por km; menor es mejor. */
  pace: number | null;
}

type KindInfo = Pick<Exercise, 'kind' | 'usesWeight'>;

const METRIC_ORDER: RecordMetric[] = ['weight', 'reps', 'duration', 'distance', 'pace'];

export function recordMetricsFor(exercise: KindInfo): RecordMetric[] {
  if (exercise.kind === 'timed') return ['duration'];
  if (exercise.kind === 'cardio') return ['distance', 'pace'];
  return exercise.usesWeight ? ['weight'] : ['reps'];
}

function isPositive(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && value > 0;
}

/** Para pace menor es mejor; para el resto, mayor. */
function isBetter(metric: RecordMetric, value: number, best: number): boolean {
  return metric === 'pace' ? value < best : value > best;
}

interface SetRowSql {
  exerciseId: number;
  exerciseName: string;
  kind: Exercise['kind'];
  usesWeight: number;
  workoutId: number;
  date: string;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceKm: number | null;
}

type Values = Partial<Record<RecordMetric, number>>;

function accumulate(values: Values, metric: RecordMetric, value: number): void {
  const current = values[metric];
  if (current === undefined || isBetter(metric, value, current)) values[metric] = value;
}

function contribute(values: Values, metrics: RecordMetric[], row: SetRowSql): void {
  for (const metric of metrics) {
    if (metric === 'weight' && isPositive(row.weightKg)) accumulate(values, metric, row.weightKg);
    else if (metric === 'reps' && isPositive(row.reps)) accumulate(values, metric, row.reps);
    else if (metric === 'duration' && isPositive(row.durationS)) accumulate(values, metric, row.durationS);
    else if (metric === 'distance' && isPositive(row.distanceKm)) accumulate(values, metric, row.distanceKm);
    else if (metric === 'pace' && isPositive(row.distanceKm) && isPositive(row.durationS)) {
      accumulate(values, metric, row.durationS / row.distanceKm);
    }
  }
}

/** Récords rotos a lo largo de todo el historial, del más antiguo al más nuevo. */
export async function listRecordEvents(
  db: Db,
  options: { exerciseId?: number } = {},
): Promise<RecordEvent[]> {
  const params: number[] = [];
  let filter = '';
  if (options.exerciseId !== undefined) {
    filter = 'AND e.id = ?';
    params.push(options.exerciseId);
  }
  const rows = await db.getAllAsync<SetRowSql>(
    `SELECT e.id AS exerciseId, e.name AS exerciseName, e.kind AS kind, e.uses_weight AS usesWeight,
            w.id AS workoutId, w.date AS date, s.weight_kg AS weightKg, s.reps AS reps,
            s.duration_s AS durationS, s.distance_km AS distanceKm
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     JOIN exercises e ON e.id = we.exercise_id
     WHERE s.done = 1 ${filter}
     ORDER BY e.id, w.date, w.id`,
    params,
  );

  const events: RecordEvent[] = [];
  let index = 0;
  while (index < rows.length) {
    const exerciseId = rows[index].exerciseId;
    const metrics = recordMetricsFor({
      kind: rows[index].kind,
      usesWeight: !!rows[index].usesWeight,
    });
    const running: Values = {};
    while (index < rows.length && rows[index].exerciseId === exerciseId) {
      const first = rows[index];
      const own: Values = {};
      while (
        index < rows.length &&
        rows[index].exerciseId === exerciseId &&
        rows[index].workoutId === first.workoutId
      ) {
        contribute(own, metrics, rows[index]);
        index += 1;
      }
      for (const metric of metrics) {
        const value = own[metric];
        if (value === undefined) continue;
        const best = running[metric];
        if (best === undefined) {
          running[metric] = value; // primer valor: línea base, no es récord
        } else if (isBetter(metric, value, best)) {
          events.push({
            workoutId: first.workoutId,
            date: first.date,
            exerciseId,
            exerciseName: first.exerciseName,
            metric,
            value,
            previous: best,
          });
          running[metric] = value;
        }
      }
    }
  }

  return events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.workoutId - b.workoutId ||
      a.exerciseName.localeCompare(b.exerciseName, 'es', { sensitivity: 'base' }) ||
      METRIC_ORDER.indexOf(a.metric) - METRIC_ORDER.indexOf(b.metric),
  );
}

/** Mejor valor por métrica en las series hechas del ejercicio, sin contar la sesión `excludeWorkoutId`. */
export async function getExerciseBests(
  db: Db,
  exerciseId: number,
  excludeWorkoutId?: number,
): Promise<ExerciseBests> {
  const params: number[] = [exerciseId];
  let exclude = '';
  if (excludeWorkoutId !== undefined) {
    exclude = 'AND w.id <> ?';
    params.push(excludeWorkoutId);
  }
  const row = await db.getFirstAsync<{
    weight: number | null;
    reps: number | null;
    duration: number | null;
    distance: number | null;
    pace: number | null;
  }>(
    `SELECT MAX(CASE WHEN s.weight_kg > 0 THEN s.weight_kg END) AS weight,
            MAX(CASE WHEN s.reps > 0 THEN s.reps END) AS reps,
            MAX(CASE WHEN s.duration_s > 0 THEN s.duration_s END) AS duration,
            MAX(CASE WHEN s.distance_km > 0 THEN s.distance_km END) AS distance,
            MIN(CASE WHEN s.distance_km > 0 AND s.duration_s > 0
                     THEN s.duration_s * 1.0 / s.distance_km END) AS pace
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE s.done = 1 AND we.exercise_id = ? ${exclude}`,
    params,
  );
  return {
    weight: row?.weight ?? null,
    reps: row?.reps ?? null,
    duration: row?.duration ?? null,
    distance: row?.distance ?? null,
    pace: row?.pace ?? null,
  };
}

/** La métrica que rompe la serie que se está confirmando, o null. Sin mejor previo no hay récord. */
export function beatenMetric(
  set: SetValues,
  exercise: KindInfo,
  bests: ExerciseBests,
): RecordMetric | null {
  for (const metric of recordMetricsFor(exercise)) {
    const best = bests[metric];
    if (best === null) continue;
    if (metric === 'weight' && isPositive(set.weightKg) && set.weightKg > best) return metric;
    if (metric === 'reps' && isPositive(set.reps) && set.reps > best) return metric;
    if (metric === 'duration' && isPositive(set.durationS) && set.durationS > best) return metric;
    if (metric === 'distance' && isPositive(set.distanceKm) && set.distanceKm > best) return metric;
    if (
      metric === 'pace' &&
      isPositive(set.distanceKm) &&
      isPositive(set.durationS) &&
      set.durationS / set.distanceKm < best
    ) {
      return metric;
    }
  }
  return null;
}

export function formatRecordValue(metric: RecordMetric, value: number): string {
  switch (metric) {
    case 'weight':
      return formatWeight(value);
    case 'reps':
      return `${formatNumber(value)} reps`;
    case 'duration':
      return formatDuration(value);
    case 'distance':
      return formatDistance(value);
    case 'pace':
      return formatPace(value);
  }
}

export function recordLabel(metric: RecordMetric): string {
  switch (metric) {
    case 'weight':
      return 'Peso máximo';
    case 'reps':
      return 'Mejor serie';
    case 'duration':
      return 'Mejor tiempo';
    case 'distance':
      return 'Más distancia';
    case 'pace':
      return 'Mejor ritmo';
  }
}
