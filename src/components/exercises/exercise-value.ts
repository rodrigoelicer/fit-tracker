/**
 * Lo que muestra la lista de ejercicios del tab Progress a la derecha de cada fila y qué ejercicios
 * llevan la marca de récord. Sin React, para poder probarlo.
 */
import type { RecordEvent, RecordMetric } from '@/db/records';
import type { LastSessionValues } from '@/db/stats';
import type { Exercise } from '@/db/types';
import { addDays, todayIso } from '@/domain/dates';
import { formatDistance, formatDuration, formatNumber, formatWeight } from '@/domain/format';

/** Cuántos días atrás cuenta un récord como "reciente" para la marca PR de la lista. */
export const RECENT_RECORD_DAYS = 30;

/**
 * El número principal de la última sesión de un ejercicio, según cómo se registra: con peso, el
 * peso más alto (o las reps, si no se anotó peso); con el peso del cuerpo, la mejor serie en reps
 * sin ayuda; por tiempo, el mejor tiempo; cardio, la distancia (o la duración si no hay distancia).
 * null si no hay con qué.
 */
export function lastSessionValue(
  exercise: Pick<Exercise, 'kind' | 'usesWeight'>,
  last: LastSessionValues | undefined,
): string | null {
  if (!last) return null;
  if (exercise.kind === 'timed') {
    return last.bestDurationS !== null && last.bestDurationS > 0 ? formatDuration(last.bestDurationS) : null;
  }
  if (exercise.kind === 'cardio') {
    if (last.distanceKm > 0) return formatDistance(last.distanceKm);
    return last.totalDurationS > 0 ? formatDuration(last.totalDurationS) : null;
  }
  // Con peso, el peso; si esa sesión no lo anotó (sentadillas sin carga, por ejemplo), las reps.
  if (exercise.usesWeight && last.topWeightKg !== null) return formatWeight(last.topWeightKg);
  if (last.bestReps === null || last.bestReps <= 0) return null;
  return `${formatNumber(last.bestReps)} ${last.bestReps === 1 ? 'rep' : 'reps'}`;
}

/**
 * Por ejercicio, la métrica del récord más reciente de los últimos 30 días (si hay). La lista de
 * eventos viene del más antiguo al más nuevo, así que el último de cada ejercicio gana.
 */
export function recentRecordMetrics(
  events: readonly Pick<RecordEvent, 'exerciseId' | 'metric' | 'date'>[],
  today = todayIso(),
): Map<number, RecordMetric> {
  const since = addDays(today, -RECENT_RECORD_DAYS);
  const recent = new Map<number, RecordMetric>();
  for (const event of events) {
    if (event.date >= since) recent.set(event.exerciseId, event.metric);
  }
  return recent;
}
