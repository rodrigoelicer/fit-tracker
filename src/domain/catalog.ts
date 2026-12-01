import type { ExerciseCategory, ExerciseKind } from '@/db/types';

export interface CatalogEntry {
  name: string;
  /** Otras formas en que el usuario escribió este ejercicio en sus notas, y sus nombres anteriores. */
  aliases: string[];
  kind: ExerciseKind;
  category: ExerciseCategory;
  usesWeight: boolean;
  usesBand: boolean;
  restSeconds: number;
}

const DUMBBELL_REST = 150; // 2:30, entre los 2 y 3 minutos que descansa con mancuernas

function dumbbell(name: string, aliases: string[] = []): CatalogEntry {
  return {
    name,
    aliases,
    kind: 'strength',
    category: 'fuerza',
    usesWeight: true,
    usesBand: false,
    restSeconds: DUMBBELL_REST,
  };
}

/** Ejercicios que el usuario ya hace, con sus descansos habituales. Se siembran al crear la base. */
export const CATALOG: CatalogEntry[] = [
  dumbbell('Dumbbell curl', ['Biceps', 'Biceps mancuernas']),
  dumbbell('Hammer curls', ['Inclined hammer curl']),
  dumbbell('Overhead triceps extension', ['Triceps', 'Triceps overhead', 'French press']),
  dumbbell('Reverse wrist curl'),
  dumbbell('Lateral raises'),
  dumbbell('Dumbbell shoulder press', ['Hombro', 'Press de hombro', 'Shoulder press', 'Press hombro mancs']),
  dumbbell('Dumbbell row', ['Remo con mancuerna', 'Espalda']),
  dumbbell('Squats', ['Sentadilla', 'Squat', 'Sentadillas']),
  {
    name: 'Pull ups',
    aliases: ['Pulls ups', 'Pull up'],
    kind: 'strength',
    category: 'calistenia',
    usesWeight: false,
    usesBand: true,
    restSeconds: 240,
  },
  {
    name: 'Chin ups',
    aliases: ['Chin up'],
    kind: 'strength',
    category: 'calistenia',
    usesWeight: false,
    usesBand: true,
    restSeconds: 240,
  },
  {
    name: 'Push ups',
    aliases: ['Push up'],
    kind: 'strength',
    category: 'calistenia',
    usesWeight: false,
    usesBand: false,
    restSeconds: 180,
  },
  {
    name: 'Dead hang',
    aliases: ['Dead hangs'],
    kind: 'timed',
    category: 'calistenia',
    usesWeight: false,
    usesBand: false,
    restSeconds: 120,
  },
  {
    name: 'Running',
    aliases: ['Trote'],
    kind: 'cardio',
    category: 'cardio',
    usesWeight: false,
    usesBand: false,
    restSeconds: 0,
  },
  {
    name: 'Indoor cycling',
    aliases: ['Bici', 'Bicicleta', 'Indoor bike', 'Cycling'],
    kind: 'cardio',
    category: 'cardio',
    usesWeight: false,
    usesBand: false,
    restSeconds: 0,
  },
];

/** Descanso por defecto para un ejercicio nuevo que no está en el catálogo. */
export function defaultRestSeconds(kind: ExerciseKind): number {
  if (kind === 'cardio') return 0;
  if (kind === 'timed') return 120;
  return DUMBBELL_REST;
}

/** Normaliza un nombre para compararlo: sin tildes, en minúsculas, sin puntos y con espacios simples. */
export function normalizeName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Busca un nombre (o alias) en el catálogo, sin distinguir mayúsculas ni tildes. */
export function findInCatalog(rawName: string): CatalogEntry | undefined {
  const wanted = normalizeName(rawName);
  return CATALOG.find(
    (entry) =>
      normalizeName(entry.name) === wanted ||
      entry.aliases.some((alias) => normalizeName(alias) === wanted),
  );
}
