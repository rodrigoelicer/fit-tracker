/**
 * Lógica de la lista de ejercicios y del formulario para crear uno: filtrar la lista y revisar
 * el nombre de un ejercicio nuevo. Sin React, para poder probarla.
 */
import type { NewExercise } from '@/db/repo';
import type { ExerciseSummary } from '@/db/stats';
import type { Exercise, ExerciseCategory } from '@/db/types';
import { normalizeName } from '@/domain/catalog';
import { formatDayAuto, todayIso } from '@/domain/dates';

export type NewExerciseType = Omit<NewExercise, 'name' | 'restSeconds'>;

/** Las cuatro formas de registrar un ejercicio, tal como se le ofrecen al crear uno. */
export const NEW_EXERCISE_TYPES: { title: string; hint: string; input: NewExerciseType }[] = [
  {
    title: 'Weighted',
    hint: 'Weight and reps, like a dumbbell curl',
    input: { kind: 'strength', category: 'fuerza', usesWeight: true },
  },
  {
    title: 'Bodyweight',
    hint: 'Reps only, like push ups',
    input: { kind: 'strength', category: 'calistenia', usesWeight: false },
  },
  {
    title: 'Timed',
    hint: 'How long you hold it, like a plank',
    input: { kind: 'timed', category: 'calistenia' },
  },
  {
    title: 'Cardio',
    hint: 'Distance and time, like running',
    input: { kind: 'cardio', category: 'cardio' },
  },
];

const GROUPS: { category: ExerciseCategory; title: string }[] = [
  { category: 'fuerza', title: 'Strength' },
  { category: 'calistenia', title: 'Calisthenics' },
  { category: 'cardio', title: 'Cardio' },
];

/**
 * Cómo se registra un ejercicio, con el mismo nombre y la misma explicación que se eligieron al
 * crearlo. Entre los de fuerza, lo decide si usa peso: el interruptor "Uses weight" lo cambia.
 */
export function exerciseType(exercise: Pick<Exercise, 'kind' | 'usesWeight'>) {
  if (exercise.kind === 'timed') return NEW_EXERCISE_TYPES[2];
  if (exercise.kind === 'cardio') return NEW_EXERCISE_TYPES[3];
  return exercise.usesWeight ? NEW_EXERCISE_TYPES[0] : NEW_EXERCISE_TYPES[1];
}

/** "Strength", "Calisthenics" o "Cardio": la categoría del ejercicio. */
export function categoryTitle(category: ExerciseCategory): string {
  return GROUPS.find((group) => group.category === category)?.title ?? category;
}

/**
 * Deja solo los ejercicios que contienen lo buscado (sin distinguir mayúsculas ni tildes), en el
 * mismo orden en que vienen.
 */
export function filterExercises(summaries: ExerciseSummary[], query = ''): ExerciseSummary[] {
  const wanted = normalizeName(query);
  if (!wanted) return summaries;
  return summaries.filter((summary) => normalizeName(summary.exercise.name).includes(wanted));
}

/**
 * "12 workouts · last Tue 3 Nov", o "No history" si nunca se ha registrado. Si la última vez fue
 * en otro año se agrega el año, para no confundirla con una fecha reciente.
 */
export function summaryCaption(summary: ExerciseSummary, today = todayIso()): string {
  if (!summary.lastDate) return 'No history';
  const count = `${summary.sessions} ${summary.sessions === 1 ? 'workout' : 'workouts'}`;
  return `${count} · last ${formatDayAuto(summary.lastDate, today)}`;
}

/** El nombre como se guarda: sin espacios de más y con la primera letra en mayúscula. */
export function cleanExerciseName(text: string): string {
  const name = text.trim().replace(/\s+/g, ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** El ejercicio existente que se llama igual (sin distinguir mayúsculas ni tildes), si hay uno. */
export function findSameName(name: string, existing: string[]): string | null {
  const wanted = normalizeName(name);
  if (!wanted) return null;
  return existing.find((other) => normalizeName(other) === wanted) ?? null;
}
