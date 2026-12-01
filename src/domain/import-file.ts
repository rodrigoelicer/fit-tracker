/**
 * Archivo JSON para importar entrenamientos. A diferencia del respaldo (una copia de las tablas),
 * está pensado para escribirse y revisarse a mano: sesiones con sus ejercicios por nombre y sus
 * series. Es lógica pura; lo que se lee queda en el mismo `ParseResult` de las notas para
 * compartir `planImport` y `applyImport`.
 *
 * El archivo se valida completo y de forma estricta: si algo no calza no se importa nada y se
 * informan todos los problemas, para corregir el archivo en vez de importar a medias.
 */
import type { ExerciseCategory } from '@/db/types';

import { parseIsoDate, toIsoDate } from './dates';
import { canonicalExercise } from './notes-import';
import { normalizeName } from './catalog';
import type {
  ExerciseDefinition,
  ParseResult,
  ParsedDay,
  ParsedEntry,
  ParsedNote,
  ParsedSet,
} from './notes-parser';

/** Categoría de un ejercicio tal como se escribe en el archivo (en la base se guarda en español). */
export type ImportFileCategory = 'strength' | 'calisthenics' | 'cardio';

/** Cómo crear un ejercicio, tal como va en el archivo: `ExerciseDefinition` con la categoría en inglés. */
export interface ImportFileDefinition extends Omit<ExerciseDefinition, 'category'> {
  category: ImportFileCategory;
}

export interface ImportFileExercise {
  /** Nombre del ejercicio. Si no existe en la app, se crea según lo que traigan sus series. */
  name: string;
  /** Texto libre para esa sesión, por ejemplo "cerro" en un trote. */
  label?: string;
  /** Dificultad percibida del ejercicio en esa sesión, de 1 a 10 (admite decimales). */
  difficulty?: number;
  sets: ParsedSet[];
}

export interface ImportFileWorkout {
  /** 'YYYY-MM-DD' */
  date: string;
  title?: string;
  notes?: string[];
  /** Puede ir vacía si la sesión se describe con `title` o `notes` ("Gym - legs"). */
  exercises: ImportFileExercise[];
}

export interface ImportFile {
  app: 'fit-tracker';
  type: 'import';
  version: 1;
  /**
   * Cómo crear los ejercicios que todavía no existen en la app. Uno que ya existe no se modifica.
   * Sin definición, el tipo de un ejercicio nuevo se deduce de sus series.
   */
  exerciseDefinitions?: ImportFileDefinition[];
  workouts: ImportFileWorkout[];
  /** Notas sueltas de un día, sin sesión (por ejemplo una lesión). */
  dayNotes?: ParsedNote[];
}

/** El archivo no se puede importar. `problems` trae todo lo que hay que corregir. */
export class ImportFileError extends Error {
  problems: string[];

  constructor(problems: string[]) {
    super(problems[0] ?? 'The file is not valid.');
    this.name = 'ImportFileError';
    this.problems = problems;
  }
}

/** No se usa `instanceof`: según cómo se compile la app, una clase que extiende Error puede perderlo. */
export function isImportFileError(error: unknown): error is ImportFileError {
  return (
    error instanceof Error &&
    error.name === 'ImportFileError' &&
    Array.isArray((error as ImportFileError).problems)
  );
}

const ROOT_KEYS = ['app', 'type', 'version', 'exerciseDefinitions', 'workouts', 'dayNotes'];
const DEFINITION_KEYS = ['name', 'kind', 'category', 'usesWeight', 'usesBand', 'restSeconds'];
const KINDS = ['strength', 'timed', 'cardio'];
const CATEGORY_FROM_FILE: Record<ImportFileCategory, ExerciseCategory> = {
  strength: 'fuerza',
  calisthenics: 'calistenia',
  cardio: 'cardio',
};
const CATEGORY_IN_FILE: Record<ExerciseCategory, ImportFileCategory> = {
  fuerza: 'strength',
  calistenia: 'calisthenics',
  cardio: 'cardio',
};
const CATEGORIES: readonly string[] = Object.keys(CATEGORY_FROM_FILE);
const MAX_REST_SECONDS = 600;
const WORKOUT_KEYS = ['date', 'title', 'notes', 'exercises'];
const EXERCISE_KEYS = ['name', 'label', 'difficulty', 'sets'];
const NOTE_KEYS = ['date', 'text'];
/** En el orden en que se escriben. */
const SET_KEYS = ['weightKg', 'reps', 'bandReps', 'durationS', 'distanceKm'] as const;
const WHOLE_NUMBER_KEYS: readonly string[] = ['durationS'];
/** Las repeticiones admiten medias: 10.5 es diez y media. */
const HALF_STEP_KEYS: readonly string[] = ['reps', 'bandReps'];

type Report = (where: string, message: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    toIsoDate(parseIsoDate(value)) === value
  );
}

function checkKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
  report: Report,
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      report(where, `unknown field "${key}" (allowed: ${allowed.join(', ')})`);
    }
  }
}

function readSet(value: unknown, where: string, report: Report): ParsedSet {
  const set: ParsedSet = {};
  if (!isRecord(value)) {
    report(where, 'must be an object, for example { "weightKg": 10, "reps": 10 }');
    return set;
  }
  checkKeys(value, SET_KEYS, where, report);
  for (const key of SET_KEYS) {
    const number = value[key];
    if (number === undefined) continue;
    const whole = WHOLE_NUMBER_KEYS.includes(key);
    if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) {
      report(where, `"${key}" must be a number greater than or equal to 0`);
    } else if (whole && !Number.isInteger(number)) {
      report(where, `"${key}" must be a whole number`);
    } else if (HALF_STEP_KEYS.includes(key) && !Number.isInteger(number * 2)) {
      report(where, `"${key}" must be a whole number or end in .5`);
    } else {
      set[key] = number;
    }
  }
  if (SET_KEYS.every((key) => value[key] === undefined)) {
    report(where, `has no values (allowed: ${SET_KEYS.join(', ')})`);
  }
  return set;
}

function readExercise(value: unknown, where: string, report: Report): ParsedEntry | null {
  if (!isRecord(value)) {
    report(where, 'must be an object with "name" and "sets"');
    return null;
  }
  const named = isText(value.name) ? `${where} (${value.name.trim()})` : where;
  checkKeys(value, EXERCISE_KEYS, named, report);
  if (!isText(value.name)) report(where, 'is missing "name", the name of the exercise');
  if (value.label !== undefined && value.label !== null && !isText(value.label)) {
    report(named, '"label" must be a string');
  }
  const difficulty = value.difficulty;
  const rated = typeof difficulty === 'number' && difficulty > 0 && difficulty <= 10;
  if (difficulty !== undefined && !rated) {
    report(named, '"difficulty" must be a number above 0 and up to 10');
  }
  const sets: ParsedSet[] = [];
  if (!Array.isArray(value.sets) || value.sets.length === 0) {
    report(named, '"sets" must be a list with at least one set');
  } else {
    value.sets.forEach((set, index) => sets.push(readSet(set, `${named}, set ${index + 1}`, report)));
  }
  if (!isText(value.name)) return null;
  const name = value.name.trim();
  const entry: ParsedEntry = {
    rawName: name,
    sets,
    line: name,
    label: isText(value.label) ? value.label.trim() : null,
  };
  if (rated) entry.difficulty = difficulty;
  return entry;
}

function readWorkout(value: unknown, where: string, report: Report): ParsedDay | null {
  if (!isRecord(value)) {
    report(where, 'must be an object with "date" and "exercises"');
    return null;
  }
  const dated = isDate(value.date) ? `${where} (${value.date})` : where;
  checkKeys(value, WORKOUT_KEYS, dated, report);
  if (!isDate(value.date)) {
    report(where, '"date" must be a real date in YYYY-MM-DD format, for example "2026-11-27"');
  }
  if (value.title !== undefined && value.title !== null && !isText(value.title)) {
    report(dated, '"title" must be a string');
  }
  const notes: string[] = [];
  if (value.notes !== undefined) {
    if (!Array.isArray(value.notes) || !value.notes.every(isText)) {
      report(dated, '"notes" must be a list of strings');
    } else {
      notes.push(...value.notes.map((note) => note.trim()));
    }
  }
  const entries: ParsedEntry[] = [];
  if (!Array.isArray(value.exercises)) {
    report(dated, '"exercises" must be the list of exercises');
  } else if (value.exercises.length === 0 && !isText(value.title) && notes.length === 0) {
    report(dated, 'a workout with no exercises needs at least "title" or "notes"');
  } else {
    value.exercises.forEach((exercise, index) => {
      const entry = readExercise(exercise, `${dated}, exercise ${index + 1}`, report);
      if (entry) entries.push(entry);
    });
  }
  if (!isDate(value.date)) return null;
  return { date: value.date, title: isText(value.title) ? value.title.trim() : null, notes, entries };
}

function readDayNote(value: unknown, where: string, report: Report): ParsedNote | null {
  if (!isRecord(value)) {
    report(where, 'must be an object with "date" and "text"');
    return null;
  }
  checkKeys(value, NOTE_KEYS, where, report);
  if (!isDate(value.date)) report(where, '"date" must be a real date in YYYY-MM-DD format');
  if (!isText(value.text)) report(where, 'is missing "text", the text of the note');
  if (!isDate(value.date) || !isText(value.text)) return null;
  return { date: value.date, text: value.text.trim() };
}

function readDefinition(value: unknown, where: string, report: Report): ExerciseDefinition | null {
  if (!isRecord(value)) {
    report(where, 'must be an object with "name", "kind" and "category"');
    return null;
  }
  const named = isText(value.name) ? `${where} (${value.name.trim()})` : where;
  checkKeys(value, DEFINITION_KEYS, named, report);
  const { kind, category, usesWeight, usesBand, restSeconds } = value;
  const problems = [
    !isText(value.name) && 'is missing "name", the name of the exercise',
    !KINDS.includes(kind as string) && `"kind" must be one of: ${KINDS.join(', ')}`,
    !CATEGORIES.includes(category as string) && `"category" must be one of: ${CATEGORIES.join(', ')}`,
    usesWeight !== undefined && typeof usesWeight !== 'boolean' && '"usesWeight" must be true or false',
    usesBand !== undefined && typeof usesBand !== 'boolean' && '"usesBand" must be true or false',
    restSeconds !== undefined &&
      !(Number.isInteger(restSeconds) && (restSeconds as number) >= 0 && (restSeconds as number) <= MAX_REST_SECONDS) &&
      `"restSeconds" must be a whole number between 0 and ${MAX_REST_SECONDS}`,
  ].filter((problem): problem is string => typeof problem === 'string');
  problems.forEach((problem) => report(named, problem));
  if (problems.length > 0 || !isText(value.name)) return null;

  const definition: ExerciseDefinition = {
    name: value.name.trim(),
    kind: kind as ExerciseDefinition['kind'],
    category: CATEGORY_FROM_FILE[category as ImportFileCategory],
  };
  if (usesWeight === true) definition.usesWeight = true;
  if (usesBand === true) definition.usesBand = true;
  if (restSeconds !== undefined) definition.restSeconds = restSeconds as number;
  return definition;
}

/** Lee y valida el archivo. Lanza `ImportFileError` si no se puede importar tal como está. */
export function parseImportFile(json: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new ImportFileError(["The file couldn't be read: it is not valid JSON."]);
  }
  if (!isRecord(data) || data.app !== 'fit-tracker') {
    throw new ImportFileError(['The file is not from Fit Tracker: it is missing "app": "fit-tracker".']);
  }
  if (data.type !== 'import') {
    throw new ImportFileError([
      Array.isArray(data.workoutExercises)
        ? 'This file is a full backup. Restore it from Settings → Restore backup.'
        : 'The file is missing "type": "import".',
    ]);
  }
  if (data.version !== 1) {
    throw new ImportFileError(['The file uses a version of the format that this app does not know.']);
  }

  const problems: string[] = [];
  const report: Report = (where, message) => problems.push(where ? `${where}: ${message}` : message);
  checkKeys(data, ROOT_KEYS, '', report);

  const definitions: ExerciseDefinition[] = [];
  if (data.exerciseDefinitions !== undefined) {
    if (!Array.isArray(data.exerciseDefinitions)) {
      report('', '"exerciseDefinitions" must be a list of exercises');
    } else {
      const seen = new Set<string>();
      data.exerciseDefinitions.forEach((value, index) => {
        const where = `Definition ${index + 1}`;
        const definition = readDefinition(value, where, report);
        if (!definition) return;
        const key = normalizeName(definition.name);
        if (seen.has(key)) report(`${where} (${definition.name})`, 'the exercise is defined twice');
        seen.add(key);
        definitions.push(definition);
      });
    }
  }

  const days: ParsedDay[] = [];
  if (!Array.isArray(data.workouts)) {
    report('', '"workouts" must be the list of workouts');
  } else {
    data.workouts.forEach((workout, index) => {
      const day = readWorkout(workout, `Workout ${index + 1}`, report);
      if (day) days.push(day);
    });
  }

  const notes: ParsedNote[] = [];
  if (data.dayNotes !== undefined) {
    if (!Array.isArray(data.dayNotes)) {
      report('', '"dayNotes" must be a list of notes');
    } else {
      data.dayNotes.forEach((note, index) => {
        const parsed = readDayNote(note, `Note ${index + 1}`, report);
        if (parsed) notes.push(parsed);
      });
    }
  }

  if (problems.length > 0) throw new ImportFileError(problems);
  if (days.length === 0 && notes.length === 0) {
    throw new ImportFileError(['The file has no workouts or notes.']);
  }
  return definitions.length > 0
    ? { days, notes, warnings: [], definitions }
    : { days, notes, warnings: [] };
}

function orderedSet(set: ParsedSet): ParsedSet {
  const ordered: ParsedSet = {};
  for (const key of SET_KEYS) {
    if (set[key] !== undefined) ordered[key] = set[key];
  }
  return ordered;
}

/** Pasa lo leído de las notas al formato del archivo, con los nombres definitivos de los ejercicios. */
export function toImportFile(parsed: ParseResult): ImportFile {
  const file: ImportFile = {
    app: 'fit-tracker',
    type: 'import',
    version: 1,
    ...(parsed.definitions && parsed.definitions.length > 0
      ? {
          exerciseDefinitions: parsed.definitions.map((definition) => ({
            ...definition,
            category: CATEGORY_IN_FILE[definition.category],
          })),
        }
      : {}),
    workouts: parsed.days.map((day) => {
      const workout: ImportFileWorkout = { date: day.date, exercises: [] };
      if (day.title) workout.title = day.title;
      if (day.notes.length > 0) workout.notes = [...day.notes];
      workout.exercises = day.entries.map((entry): ImportFileExercise => {
        const { name, label } = canonicalExercise(entry);
        // En este orden se escriben en el archivo: nombre, etiqueta, dificultad, series.
        return {
          name,
          ...(label ? { label } : {}),
          ...(entry.difficulty !== undefined ? { difficulty: entry.difficulty } : {}),
          sets: entry.sets.map(orderedSet),
        };
      });
      return workout;
    }),
  };
  if (parsed.notes.length > 0) file.dayNotes = parsed.notes.map(({ date, text }) => ({ date, text }));
  return file;
}

function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (isRecord(value)) {
    const fields = Object.entries(value)
      .filter(([, field]) => field !== undefined)
      .map(([key, field]) => `${JSON.stringify(key)}: ${inline(field)}`);
    return fields.length > 0 ? `{ ${fields.join(', ')} }` : '{}';
  }
  return JSON.stringify(value);
}

/** Texto del archivo con una línea por ejercicio, para poder revisarlo a mano. */
export function formatImportFile(file: ImportFile): string {
  const workouts = file.workouts.map((workout) => {
    const fields = [`      "date": ${JSON.stringify(workout.date)}`];
    if (workout.title) fields.push(`      "title": ${JSON.stringify(workout.title)}`);
    if (workout.notes && workout.notes.length > 0) fields.push(`      "notes": ${inline(workout.notes)}`);
    const exercises = workout.exercises.map((exercise) => `        ${inline(exercise)}`);
    fields.push(
      exercises.length > 0
        ? `      "exercises": [\n${exercises.join(',\n')}\n      ]`
        : '      "exercises": []',
    );
    return `    {\n${fields.join(',\n')}\n    }`;
  });
  const sections = ['  "app": "fit-tracker"', '  "type": "import"', '  "version": 1'];
  if (file.exerciseDefinitions && file.exerciseDefinitions.length > 0) {
    const definitions = file.exerciseDefinitions.map(
      ({ name, kind, category, usesWeight, usesBand, restSeconds }) =>
        `    ${inline({ name, kind, category, usesWeight, usesBand, restSeconds })}`,
    );
    sections.push(`  "exerciseDefinitions": [\n${definitions.join(',\n')}\n  ]`);
  }
  sections.push(`  "workouts": [\n${workouts.join(',\n')}\n  ]`);
  if (file.dayNotes && file.dayNotes.length > 0) {
    const notes = file.dayNotes.map((note) => `    ${inline(note)}`);
    sections.push(`  "dayNotes": [\n${notes.join(',\n')}\n  ]`);
  }
  return `{\n${sections.join(',\n')}\n}\n`;
}
