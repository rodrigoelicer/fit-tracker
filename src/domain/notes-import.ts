/**
 * Importa a la base de datos lo que leyó `parseImportFile` (un archivo JSON) o `parseNotes` (las
 * notas en texto libre). Primero se arma un plan (solo lectura) para mostrarlo al usuario y
 * después se aplica en una sola transacción.
 */
import type { Db } from '@/db/database';
import {
  addDayNote,
  addSet,
  addWorkoutExercise,
  createExercise,
  createWorkout,
  findExerciseByName,
  listDayNotes,
  listExercises,
  listWorkoutDates,
  type NewExercise,
} from '@/db/repo';

import { CATALOG, defaultRestSeconds, findInCatalog, normalizeName } from './catalog';
import type { SetFormatExercise } from './format';
import type {
  ExerciseDefinition,
  ParseResult,
  ParseWarning,
  ParsedDay,
  ParsedEntry,
  ParsedNote,
  ParsedSet,
} from './notes-parser';

export type ImportStatus = 'new' | 'duplicate';
export interface PlannedDay {
  day: ParsedDay;
  status: ImportStatus;
  /**
   * Por cada entrada de `day.entries` (en el mismo orden), el tipo del ejercicio en que queda
   * guardada: con él la vista previa muestra las series como se verán en la app.
   */
  exercises: SetFormatExercise[];
}
export interface PlannedNote {
  note: ParsedNote;
  status: ImportStatus;
}
export interface ImportPlan {
  days: PlannedDay[];
  notes: PlannedNote[];
  /** Ejercicios que `applyImport` crearía (sin repetir, solo de días nuevos). */
  newExercises: string[];
  warnings: ParseWarning[];
  /** Definiciones que trae el archivo, para crear los ejercicios que falten. */
  definitions: ExerciseDefinition[];
}
export interface ImportSummary {
  workouts: number;
  sets: number;
  notes: number;
  exercisesCreated: string[];
}

interface Resolution {
  /** Nombre del ejercicio en la base (existente o por crear). */
  name: string;
  /** Cómo crearlo si no existe todavía. */
  spec: NewExercise;
  label: string | null;
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function catalogSpec(name: string): NewExercise {
  const entry = CATALOG.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`${name} is missing from the catalog`);
  return {
    name: entry.name,
    kind: entry.kind,
    category: entry.category,
    usesWeight: entry.usesWeight,
    usesBand: entry.usesBand,
    restSeconds: entry.restSeconds,
  };
}

function inferSpec(name: string, sets: ParsedSet[]): NewExercise {
  const anyWeight = sets.some((s) => s.weightKg !== undefined);
  const anyReps = sets.some((s) => s.reps !== undefined);
  const anyDistance = sets.some((s) => s.distanceKm !== undefined);
  const usesBand = sets.some((s) => s.bandReps !== undefined);
  const longest = Math.max(0, ...sets.map((s) => s.durationS ?? 0));

  // Peso con tiempo y sin repeticiones es una plancha con peso agregado, no un ejercicio de mancuernas.
  if (anyWeight && !anyReps && !anyDistance && longest > 0) {
    return { name, kind: 'timed', category: 'calistenia', usesWeight: false, usesBand: false, restSeconds: defaultRestSeconds('timed') };
  }
  if (anyWeight) {
    return { name, kind: 'strength', category: 'fuerza', usesWeight: true, usesBand, restSeconds: defaultRestSeconds('strength') };
  }
  if (anyReps || (!anyDistance && longest === 0)) {
    return { name, kind: 'strength', category: 'calistenia', usesWeight: false, usesBand, restSeconds: defaultRestSeconds('strength') };
  }
  if (!anyDistance && longest < 600) {
    return { name, kind: 'timed', category: 'calistenia', usesWeight: false, usesBand: false, restSeconds: defaultRestSeconds('timed') };
  }
  return { name, kind: 'cardio', category: 'cardio', usesWeight: false, usesBand: false, restSeconds: defaultRestSeconds('cardio') };
}

/** El ejercicio del catálogo al que van los trotes con nombre propio. */
const RUNNING = 'Running';

/**
 * En las notas, una línea que solo trae distancias y no es un ejercicio conocido es un trote con
 * nombre propio ("Cerro 6km"). En un archivo JSON el nombre se respeta tal cual.
 */
function isNamedRun(entry: ParsedEntry): boolean {
  return (
    entry.label === undefined &&
    entry.sets.length > 0 &&
    entry.sets.every((s) => s.distanceKm !== undefined && s.reps === undefined && s.weightKg === undefined)
  );
}

/** Nombre y etiqueta con que queda una entrada, sin mirar qué ejercicios hay en la base. */
export function canonicalExercise(entry: ParsedEntry): { name: string; label: string | null } {
  const label = entry.label ?? null;
  const catalogEntry = findInCatalog(entry.rawName);
  if (catalogEntry) return { name: catalogEntry.name, label };
  if (isNamedRun(entry)) return { name: RUNNING, label: entry.rawName };
  return { name: upperFirst(entry.rawName), label };
}

type Definitions = Map<string, ExerciseDefinition>;

function indexDefinitions(definitions: ExerciseDefinition[] | undefined): Definitions {
  return new Map((definitions ?? []).map((definition) => [normalizeName(definition.name), definition]));
}

/**
 * `known`: nombre normalizado -> nombre real de los ejercicios que ya existen (o se van a crear).
 * Un ejercicio que no existe se crea como diga su definición; sin definición, según sus series.
 */
function resolveExercise(
  entry: ParsedEntry,
  known: Map<string, string>,
  definitions: Definitions,
): Resolution {
  const label = entry.label ?? null;
  const catalogEntry = findInCatalog(entry.rawName);
  if (catalogEntry) {
    return { name: catalogEntry.name, spec: catalogSpec(catalogEntry.name), label };
  }

  const existing = known.get(normalizeName(entry.rawName));
  if (existing) {
    return { name: existing, spec: { name: existing, kind: 'strength', category: 'fuerza' }, label };
  }

  if (isNamedRun(entry)) {
    return { name: RUNNING, spec: catalogSpec(RUNNING), label: entry.rawName };
  }

  const definition = definitions.get(normalizeName(entry.rawName));
  if (definition) {
    const restSeconds = definition.restSeconds ?? defaultRestSeconds(definition.kind);
    return { name: definition.name, spec: { ...definition, restSeconds }, label };
  }

  const name = upperFirst(entry.rawName);
  return { name, spec: inferSpec(name, entry.sets), label };
}

async function knownExercises(db: Db): Promise<Map<string, string>> {
  const known = new Map<string, string>();
  for (const exercise of await listExercises(db)) known.set(normalizeName(exercise.name), exercise.name);
  return known;
}

export async function planImport(db: Db, parsed: ParseResult): Promise<ImportPlan> {
  const dates = new Set(await listWorkoutDates(db));
  const existingNotes = new Set((await listDayNotes(db)).map((n) => `${n.date}\n${n.text}`));
  const existing = await listExercises(db);
  const known = new Map(existing.map((exercise) => [normalizeName(exercise.name), exercise.name]));
  // Tipo de cada ejercicio por nombre normalizado: los de la base y los que se van a crear.
  const formats = new Map<string, SetFormatExercise>(
    existing.map(({ name, kind, usesWeight }) => [normalizeName(name), { kind, usesWeight }]),
  );

  const definitions = indexDefinitions(parsed.definitions);
  const newExercises: string[] = [];
  const days: PlannedDay[] = parsed.days.map((day) => {
    const status: ImportStatus = dates.has(day.date) ? 'duplicate' : 'new';
    const exercises = day.entries.map((entry) => {
      const resolution = resolveExercise(entry, known, definitions);
      const key = normalizeName(resolution.name);
      const format = formats.get(key) ?? {
        kind: resolution.spec.kind,
        usesWeight: resolution.spec.usesWeight ?? false,
      };
      // Solo los días nuevos crean ejercicios, con el tipo de la primera entrada que los trae.
      if (status === 'new' && !known.has(key)) {
        known.set(key, resolution.name);
        formats.set(key, format);
        newExercises.push(resolution.name);
      }
      return format;
    });
    return { day, status, exercises };
  });
  const notes: PlannedNote[] = parsed.notes.map((note) => ({
    note,
    status: existingNotes.has(`${note.date}\n${note.text}`) ? 'duplicate' : 'new',
  }));

  return { days, notes, newExercises, warnings: parsed.warnings, definitions: parsed.definitions ?? [] };
}

export async function applyImport(db: Db, plan: ImportPlan): Promise<ImportSummary> {
  const summary: ImportSummary = { workouts: 0, sets: 0, notes: 0, exercisesCreated: [] };

  const definitions = indexDefinitions(plan.definitions);

  await db.withTransactionAsync(async () => {
    const known = await knownExercises(db);
    const ids = new Map<string, number>();

    const exerciseId = async (resolution: Resolution): Promise<number> => {
      const key = normalizeName(resolution.name);
      const cached = ids.get(key);
      if (cached !== undefined) return cached;
      let exercise = await findExerciseByName(db, resolution.name);
      if (!exercise) {
        exercise = await createExercise(db, resolution.spec);
        summary.exercisesCreated.push(exercise.name);
        known.set(key, exercise.name);
      }
      ids.set(key, exercise.id);
      return exercise.id;
    };

    for (const { day, status } of plan.days) {
      if (status !== 'new') continue;
      const workoutId = await createWorkout(db, {
        date: day.date,
        title: day.title,
        note: day.notes.length > 0 ? day.notes.join('\n') : null,
        startedAt: null,
        finishedAt: `${day.date}T12:00:00`,
        source: 'import',
      });
      summary.workouts += 1;

      for (const entry of day.entries) {
        const resolution = resolveExercise(entry, known, definitions);
        const id = await exerciseId(resolution);
        const workoutExerciseId = await addWorkoutExercise(
          db,
          workoutId,
          id,
          resolution.label,
          entry.difficulty ?? null,
        );
        for (const set of entry.sets) {
          await addSet(db, workoutExerciseId, set, { done: true });
          summary.sets += 1;
        }
      }
    }

    for (const { note, status } of plan.notes) {
      if (status !== 'new') continue;
      await addDayNote(db, note.date, note.text);
      summary.notes += 1;
    }
  });

  return summary;
}
