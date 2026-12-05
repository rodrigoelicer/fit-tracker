/**
 * Lógica de la pestaña de ejercicios y del formulario para crear uno: agrupar y filtrar la lista,
 * y revisar el nombre de un ejercicio nuevo. Sin React, para poder probarla.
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

/** "Strength", "Calisthenics" o "Cardio": el grupo en que aparece en la pestaña de ejercicios. */
export function categoryTitle(category: ExerciseCategory): string {
  return GROUPS.find((group) => group.category === category)?.title ?? category;
}

export type ExerciseSort = 'count' | 'recent' | 'name';

/** Los órdenes de la pestaña de ejercicios; el primero es el que se usa al abrirla. */
export const EXERCISE_SORTS: { key: ExerciseSort; label: string }[] = [
  { key: 'count', label: 'Most done' },
  { key: 'recent', label: 'Recent' },
  { key: 'name', label: 'A–Z' },
];

function byName(a: ExerciseSummary, b: ExerciseSummary): number {
  return a.exercise.name.localeCompare(b.exercise.name, 'es', { sensitivity: 'base' });
}

/**
 * Ordena los ejercicios: por cantidad de sesiones (más hechos primero), por la última vez (más
 * recientes primero; los que nunca se hicieron, al final) o por nombre. A igual valor, por nombre.
 */
export function sortExercises(summaries: readonly ExerciseSummary[], sort: ExerciseSort): ExerciseSummary[] {
  const sorted = [...summaries];
  if (sort === 'count') return sorted.sort((a, b) => b.sessions - a.sessions || byName(a, b));
  if (sort === 'recent') {
    return sorted.sort((a, b) => {
      if (a.lastDate !== b.lastDate) {
        if (a.lastDate === null) return 1;
        if (b.lastDate === null) return -1;
        return a.lastDate < b.lastDate ? 1 : -1;
      }
      return byName(a, b);
    });
  }
  return sorted.sort(byName);
}

export interface ExerciseGroup {
  category: ExerciseCategory;
  title: string;
  items: ExerciseSummary[];
}

/**
 * Los ejercicios por categoría, en el orden en que vienen, dejando solo los que contienen lo
 * buscado (sin distinguir mayúsculas ni tildes). Las categorías que quedan vacías no se devuelven.
 */
export function groupExercises(summaries: ExerciseSummary[], query = ''): ExerciseGroup[] {
  const wanted = normalizeName(query);
  const matching = wanted
    ? summaries.filter((summary) => normalizeName(summary.exercise.name).includes(wanted))
    : summaries;
  return GROUPS.map((group) => ({
    ...group,
    items: matching.filter((summary) => summary.exercise.category === group.category),
  })).filter((group) => group.items.length > 0);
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
