/**
 * Tipos del modelo de datos. Las fechas de calendario son texto 'YYYY-MM-DD' en hora local;
 * los instantes (`startedAt`, `finishedAt`, `doneAt`) son ISO 8601.
 */

/**
 * Qué campos lleva cada serie de un ejercicio:
 * - `strength`: repeticiones, con peso opcional (`usesWeight`) y reps con banda opcionales (`usesBand`).
 * - `timed`: duración en segundos (por ejemplo dead hang).
 * - `cardio`: distancia en km y/o duración en segundos (trote, bici).
 */
export type ExerciseKind = 'strength' | 'timed' | 'cardio';

export type ExerciseCategory = 'fuerza' | 'calistenia' | 'cardio';

export interface Exercise {
  id: number;
  name: string;
  kind: ExerciseKind;
  category: ExerciseCategory;
  /**
   * Muestra el campo de peso. El peso se anota por mancuerna, tal como lo escribe el usuario.
   * Sin esto (peso del cuerpo), una serie igual puede llevar peso agregado: pull ups con lastre.
   */
  usesWeight: boolean;
  /** Muestra el campo de repeticiones con banda elástica (el "(+2)" de las pull ups). */
  usesBand: boolean;
  /** Descanso por defecto después de cada serie, en segundos. 0 = sin temporizador. */
  restSeconds: number;
}

export type WorkoutSource = 'app' | 'import';

export interface Workout {
  id: number;
  date: string;
  /** Título libre de la sesión, por ejemplo "Gym - legs". */
  title: string | null;
  note: string | null;
  startedAt: string | null;
  /** null mientras la sesión está en curso. Las sesiones importadas siempre lo traen. */
  finishedAt: string | null;
  source: WorkoutSource;
}

export interface WorkoutExercise {
  id: number;
  workoutId: number;
  exerciseId: number;
  position: number;
  /** Nombre propio de esta aparición, por ejemplo "City 10K 2026" sobre el ejercicio Running. */
  label: string | null;
  /** Dificultad percibida del ejercicio en esa sesión: más de 0 y hasta 10, admite decimales (8.5). */
  difficulty: number | null;
}

/** Valores de una serie. Cada ejercicio usa solo los campos de su `kind`. */
export interface SetValues {
  weightKg?: number | null;
  reps?: number | null;
  bandReps?: number | null;
  durationS?: number | null;
  distanceKm?: number | null;
}

export interface SetRow {
  id: number;
  workoutExerciseId: number;
  position: number;
  /**
   * Con `usesWeight`, el peso por mancuerna. En los ejercicios con el peso del cuerpo (pull ups,
   * plank) es el peso agregado, opcional.
   */
  weightKg: number | null;
  /** Repeticiones sin ayuda. Pueden terminar en .5: media repetición. */
  reps: number | null;
  /** Repeticiones con banda elástica. También admiten medias. */
  bandReps: number | null;
  durationS: number | null;
  distanceKm: number | null;
  /** false = serie planificada (precargada desde la última vez) que aún no se confirma. */
  done: boolean;
  doneAt: string | null;
}

export interface WorkoutExerciseDetail extends WorkoutExercise {
  exercise: Exercise;
  sets: SetRow[];
}

export interface WorkoutDetail extends Workout {
  exercises: WorkoutExerciseDetail[];
}

export interface DayNote {
  id: number;
  date: string;
  text: string;
}
