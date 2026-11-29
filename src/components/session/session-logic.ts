/** Cálculos puros sobre la sesión en curso: series planificadas, foco y siguiente serie. */
import type {
  ExerciseKind,
  SetRow,
  SetValues,
  WorkoutDetail,
  WorkoutExerciseDetail,
} from '@/db/types';

export interface PlannedRef {
  entry: WorkoutExerciseDetail;
  set: SetRow;
  /** Posición del ejercicio en la sesión (desde 0). */
  entryIndex: number;
  /** Posición de la serie dentro del ejercicio (desde 0). */
  setIndex: number;
}

/** Series planificadas (no hechas), en el orden de la pantalla. */
export function plannedSets(workout: WorkoutDetail): PlannedRef[] {
  const result: PlannedRef[] = [];
  workout.exercises.forEach((entry, entryIndex) => {
    entry.sets.forEach((set, setIndex) => {
      if (!set.done) result.push({ entry, set, entryIndex, setIndex });
    });
  });
  return result;
}

/**
 * La serie que sigue después de confirmar `current`: primero las siguientes del mismo ejercicio,
 * luego las anteriores del mismo ejercicio, luego los ejercicios de más abajo y al final los de arriba.
 */
export function nextPlanned(workout: WorkoutDetail, current: SetRow): PlannedRef | null {
  const all = plannedSets(workout);
  const self = all.find((ref) => ref.set.id === current.id);
  if (!self) return all[0] ?? null;
  const rank = (ref: PlannedRef): number => {
    if (ref.entryIndex === self.entryIndex) return ref.setIndex > self.setIndex ? 0 : 1;
    return ref.entryIndex > self.entryIndex ? 2 : 3;
  };
  let best: PlannedRef | null = null;
  for (const ref of all) {
    if (ref.set.id === current.id) continue;
    if (!best || rank(ref) < rank(best)) best = ref;
  }
  return best;
}

/**
 * Si cambió el peso respecto de lo planificado, las demás series planificadas del ejercicio que
 * seguían con el peso viejo pasan al nuevo. Las que venían con otro peso se respetan.
 */
export function setsToRetarget(
  entry: WorkoutExerciseDetail,
  current: SetRow,
  values: SetValues,
): SetRow[] {
  if (entry.exercise.kind !== 'strength' || !entry.exercise.usesWeight) return [];
  const newWeight = values.weightKg ?? null;
  if (newWeight === null || newWeight === current.weightKg) return [];
  return entry.sets.filter(
    (set) => !set.done && set.id !== current.id && set.weightKg === current.weightKg,
  );
}

/** Si la serie tiene lo mínimo para darla por hecha. */
export function canComplete(kind: ExerciseKind, values: SetValues): boolean {
  if (kind === 'timed') return (values.durationS ?? 0) > 0;
  if (kind === 'cardio') return (values.distanceKm ?? 0) > 0 || (values.durationS ?? 0) > 0;
  return values.reps != null || values.bandReps != null;
}

/** Clave que cambia cuando cambian los valores planificados, para reiniciar el borrador del editor. */
export function setKey(set: SetRow): string {
  return [set.id, set.weightKg, set.reps, set.bandReps, set.durationS, set.distanceKm].join(':');
}

export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
