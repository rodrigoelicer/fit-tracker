/**
 * Las columnas de la tabla de series de un ejercicio (sesión y sesión guardada). Cada número va
 * bajo el nombre de lo que es (kg, reps, with band), así no se confunde cuál es cuál. Sin React,
 * para poder probarlas.
 */
import type { Exercise, SetValues } from '@/db/types';
import { formatClock, formatDuration, formatNumber } from '@/domain/format';

export interface SetColumn {
  key: 'kg' | 'reps' | 'band' | 'added' | 'time' | 'km';
  /** Encabezado de la columna: "kg", "reps", "with band", "+kg", "time", "km". */
  label: string;
  /** El valor de una serie en esa columna; "–" si no tiene. */
  value: (set: SetValues) => string;
}

export type SetColumnsExercise = Pick<Exercise, 'kind' | 'usesWeight' | 'usesBand'>;

const EMPTY = '–';

function plain(value: number | null | undefined): string {
  return value === null || value === undefined ? EMPTY : formatNumber(value);
}

function positive(value: number | null | undefined, format: (n: number) => string): string {
  return value !== null && value !== undefined && value > 0 ? format(value) : EMPTY;
}

const ADDED: SetColumn = {
  key: 'added',
  label: '+kg',
  value: (set) => positive(set.weightKg, (kg) => `+${formatNumber(kg)}`),
};

/**
 * Las columnas según cómo se registra el ejercicio. El peso agregado (pull ups con lastre, dead hang
 * con peso) solo aparece si alguna de las series lo lleva.
 */
export function setColumns(exercise: SetColumnsExercise, sets: readonly SetValues[]): SetColumn[] {
  const anyAdded = !exercise.usesWeight && sets.some((set) => (set.weightKg ?? 0) > 0);
  if (exercise.kind === 'cardio') {
    return [
      { key: 'km', label: 'km', value: (set) => positive(set.distanceKm, formatNumber) },
      { key: 'time', label: 'time', value: (set) => positive(set.durationS, formatClock) },
    ];
  }
  if (exercise.kind === 'timed') {
    const time: SetColumn = {
      key: 'time',
      label: 'time',
      value: (set) => (set.durationS === null || set.durationS === undefined ? EMPTY : formatDuration(set.durationS)),
    };
    return anyAdded ? [time, ADDED] : [time];
  }
  const columns: SetColumn[] = [];
  if (exercise.usesWeight) {
    columns.push({ key: 'kg', label: 'kg', value: (set) => plain(set.weightKg) });
  }
  columns.push({ key: 'reps', label: 'reps', value: (set) => plain(set.reps) });
  if (exercise.usesBand) {
    columns.push({ key: 'band', label: 'with band', value: (set) => positive(set.bandReps, formatNumber) });
  }
  if (anyAdded) columns.push(ADDED);
  return columns;
}
