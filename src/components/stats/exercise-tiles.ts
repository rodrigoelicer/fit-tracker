/** Las tarjetas con los mejores números de un ejercicio. Sin React, para poder probarlas. */
import type { ExerciseSessionPoint } from '@/db/stats';
import type { Exercise } from '@/db/types';
import { formatDayAuto, todayIso } from '@/domain/dates';
import {
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatWeight,
} from '@/domain/format';

export interface Tile {
  label: string;
  value: string;
  /** Fecha de la sesión de donde sale el valor. */
  date?: string;
  /** Sesión que se abre al tocar la tarjeta. Sin esto, la tarjeta no se puede tocar. */
  workoutId?: number;
}

const higher = (a: number, b: number) => a > b;
const lower = (a: number, b: number) => a < b;

/**
 * La tarjeta de una marca: el mejor valor y la sesión en que se consiguió por primera vez (si
 * después se igualó, sigue llevando a la primera, que es cuando se puso la marca).
 */
function bestTile(
  label: string,
  series: readonly ExerciseSessionPoint[],
  get: (point: ExerciseSessionPoint) => number | null,
  better: (a: number, b: number) => boolean,
  format: (value: number) => string,
  today: string,
): Tile {
  let best: { point: ExerciseSessionPoint; value: number } | null = null;
  for (const point of series) {
    const value = get(point);
    if (value === null) continue;
    if (best === null || better(value, best.value)) best = { point, value };
  }
  if (best === null) return { label, value: '–' };
  return {
    label,
    value: format(best.value),
    date: formatDayAuto(best.point.date, today),
    workoutId: best.point.workoutId,
  };
}

/** Las tarjetas de arriba de la página del ejercicio, según cómo se registra. */
export function buildTiles(
  exercise: Exercise,
  series: readonly ExerciseSessionPoint[],
  today = todayIso(),
): Tile[] {
  const sessions: Tile = { label: 'Workouts', value: String(series.length) };
  const best = (
    label: string,
    get: (point: ExerciseSessionPoint) => number | null,
    format: (value: number) => string,
    better = higher,
  ) => bestTile(label, series, get, better, format, today);

  if (exercise.kind === 'timed') {
    return [best('Best time', (p) => p.bestDurationS, formatDuration), sessions];
  }
  if (exercise.kind === 'cardio') {
    const total = series.reduce((sum, p) => sum + p.distanceKm, 0);
    const tiles = [
      best('Longest distance', (p) => (p.distanceKm > 0 ? p.distanceKm : null), formatDistance),
      { label: 'Total', value: formatDistance(total) },
    ];
    if (series.some((p) => p.paceSPerKm !== null)) {
      tiles.push(best('Best pace', (p) => p.paceSPerKm, formatPace, lower));
    }
    return [...tiles, sessions];
  }
  if (exercise.usesWeight) {
    const last = series[series.length - 1];
    const lastTile: Tile = last
      ? {
          label: 'Last workout',
          value: last.topWeightKg === null ? '–' : formatWeight(last.topWeightKg),
          date: formatDayAuto(last.date, today),
          workoutId: last.workoutId,
        }
      : { label: 'Last workout', value: '–' };
    return [best('Max weight', (p) => p.topWeightKg, formatWeight), lastTile, sessions];
  }
  return [
    best('Best set', (p) => p.bestReps, formatNumber),
    best('Most reps in a workout', (p) => p.reps, formatNumber),
    sessions,
  ];
}
