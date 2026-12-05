/** La marca que encabeza la página de un ejercicio. Sin React, para poder probarla. */
import type { ExerciseSessionPoint } from '@/db/stats';
import type { Exercise } from '@/db/types';
import { formatDayAuto, todayIso } from '@/domain/dates';
import { formatDistance, formatDuration, formatNumber, formatWeight } from '@/domain/format';

export interface BestMark {
  /** Qué marca es: "Max weight", "Best set", "Best time", "Longest distance". */
  label: string;
  value: string;
  /** Fecha de la sesión de donde sale el valor. */
  date: string;
  /** Sesión que se abre al tocar la marca. */
  workoutId: number;
}

/**
 * La marca principal del ejercicio, según cómo se registra, y la sesión en que se consiguió por
 * primera vez (si después se igualó, sigue llevando a la primera, que es cuando se puso la marca).
 * null si todavía no hay con qué.
 */
export function buildBestMark(
  exercise: Exercise,
  series: readonly ExerciseSessionPoint[],
  today = todayIso(),
): BestMark | null {
  let label: string;
  let get: (point: ExerciseSessionPoint) => number | null;
  let format: (value: number) => string;
  if (exercise.kind === 'timed') {
    label = 'Best time';
    get = (p) => p.bestDurationS;
    format = formatDuration;
  } else if (exercise.kind === 'cardio') {
    label = 'Longest distance';
    get = (p) => (p.distanceKm > 0 ? p.distanceKm : null);
    format = formatDistance;
  } else if (exercise.usesWeight) {
    label = 'Max weight';
    get = (p) => p.topWeightKg;
    format = formatWeight;
  } else {
    label = 'Best set';
    get = (p) => p.bestReps;
    format = (value) => `${formatNumber(value)} ${value === 1 ? 'rep' : 'reps'}`;
  }

  let best: { point: ExerciseSessionPoint; value: number } | null = null;
  for (const point of series) {
    const value = get(point);
    if (value === null) continue;
    if (best === null || value > best.value) best = { point, value };
  }
  if (best === null) return null;
  return {
    label,
    value: format(best.value),
    date: formatDayAuto(best.point.date, today),
    workoutId: best.point.workoutId,
  };
}
