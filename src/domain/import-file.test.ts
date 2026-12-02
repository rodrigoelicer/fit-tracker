import { describe, expect, it } from 'vitest';

import { exportBackup, isBackupFile, parseBackup } from '@/db/backup';
import { findExerciseByName, listExercises, listWorkoutDetails } from '@/db/repo';
import { createMigratedTestDb, REAL_NOTES } from '@/db/testing';

import {
  formatImportFile,
  isImportFileError,
  parseImportFile,
  toImportFile,
  type ImportFile,
} from './import-file';
import { applyImport, planImport } from './notes-import';
import { parseNotes } from './notes-parser';

const NOTES = REAL_NOTES ?? '';

function file(workouts: unknown, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ app: 'fit-tracker', type: 'import', version: 1, workouts, ...extra });
}

function problemsOf(json: string): string[] {
  try {
    parseImportFile(json);
  } catch (error) {
    if (isImportFileError(error)) return error.problems;
    throw error;
  }
  throw new Error('se esperaba que el archivo fuera rechazado');
}

describe('parseImportFile', () => {
  it('lee sesiones, ejercicios, series y notas', () => {
    const parsed = parseImportFile(
      file(
        [
          {
            date: '2026-11-27',
            title: 'Brazos',
            notes: [' Con poco tiempo '],
            exercises: [
              { name: ' Biceps ', sets: [{ weightKg: 10, reps: 10 }, { weightKg: 11.5, reps: 8 }] },
              { name: 'Pull ups', difficulty: 8.5, sets: [{ weightKg: 10, reps: 9.5, bandReps: 1 }] },
              { name: 'Trote', label: 'cerro', sets: [{ distanceKm: 5.2, durationS: 1800 }] },
            ],
          },
        ],
        { dayNotes: [{ date: '2026-08-10', text: 'Sore knee' }] },
      ),
    );

    expect(parsed.warnings).toEqual([]);
    expect(parsed.notes).toEqual([{ date: '2026-08-10', text: 'Sore knee' }]);
    expect(parsed.days).toEqual([
      {
        date: '2026-11-27',
        title: 'Brazos',
        notes: ['Con poco tiempo'],
        entries: [
          {
            rawName: 'Biceps',
            line: 'Biceps',
            label: null,
            sets: [
              { weightKg: 10, reps: 10 },
              { weightKg: 11.5, reps: 8 },
            ],
          },
          {
            rawName: 'Pull ups',
            line: 'Pull ups',
            label: null,
            difficulty: 8.5,
            sets: [{ weightKg: 10, reps: 9.5, bandReps: 1 }],
          },
          {
            rawName: 'Trote',
            line: 'Trote',
            label: 'cerro',
            sets: [{ durationS: 1800, distanceKm: 5.2 }],
          },
        ],
      },
    ]);
  });

  it('rechaza lo que no es un archivo para importar, diciendo por qué', () => {
    expect(problemsOf('esto no es json')).toEqual([
      "The file couldn't be read: it is not valid JSON.",
    ]);
    expect(problemsOf('[]')[0]).toContain('not from Fit Tracker');
    expect(problemsOf(JSON.stringify({ app: 'fit-tracker', version: 1, workouts: [] }))[0]).toContain(
      '"type": "import"',
    );
    expect(
      problemsOf(JSON.stringify({ app: 'fit-tracker', type: 'import', version: 2, workouts: [] }))[0],
    ).toContain('version');
    expect(problemsOf(file([]))).toEqual(['The file has no workouts or notes.']);
  });

  it('reconoce un respaldo y no lo trata como archivo de entrenamientos', async () => {
    const db = await createMigratedTestDb();
    const backup = JSON.stringify(await exportBackup(db, new Date(2026, 10, 30)));
    expect(isBackupFile(backup)).toBe(true);
    expect(problemsOf(backup)).toEqual([
      'This file is a full backup, not a list of workouts to import.',
    ]);
  });

  it('un archivo de entrenamientos, uno ajeno o uno ilegible no son un respaldo', () => {
    expect(isBackupFile(file([]))).toBe(false);
    expect(isBackupFile('{"app":"otra","workoutExercises":[]}')).toBe(false);
    expect(isBackupFile('esto no es JSON')).toBe(false);
  });

  it('informa todos los problemas juntos, con su ubicación, y no importa nada', () => {
    const problems = problemsOf(
      file([
        { date: '2026-02-30', exercises: [{ name: 'Biceps', sets: [{ reps: 10 }] }] },
        {
          date: '2026-11-20',
          titulo: 'x',
          exercises: [
            { name: 'Pull ups', difficulty: 11, sets: [{ reps: 9.25 }, { weight: 10, reps: 8 }, {}, { reps: -1 }, { durationS: 1.5 }] },
            { sets: [{ reps: 1 }] },
            { name: 'Push ups', sets: [] },
          ],
        },
        { date: '2026-11-21', exercises: [] },
        { date: '2026-11-22' },
      ]),
    );

    expect(problems).toEqual([
      'Workout 1: "date" must be a real date in YYYY-MM-DD format, for example "2026-11-27"',
      'Workout 2 (2026-11-20): unknown field "titulo" (allowed: date, title, notes, exercises)',
      'Workout 2 (2026-11-20), exercise 1 (Pull ups): "difficulty" must be a number above 0 and up to 10',
      'Workout 2 (2026-11-20), exercise 1 (Pull ups), set 1: "reps" must be a whole number or end in .5',
      'Workout 2 (2026-11-20), exercise 1 (Pull ups), set 2: unknown field "weight" (allowed: weightKg, reps, bandReps, durationS, distanceKm)',
      'Workout 2 (2026-11-20), exercise 1 (Pull ups), set 3: has no values (allowed: weightKg, reps, bandReps, durationS, distanceKm)',
      'Workout 2 (2026-11-20), exercise 1 (Pull ups), set 4: "reps" must be a number greater than or equal to 0',
      'Workout 2 (2026-11-20), exercise 1 (Pull ups), set 5: "durationS" must be a whole number',
      'Workout 2 (2026-11-20), exercise 2: is missing "name", the name of the exercise',
      'Workout 2 (2026-11-20), exercise 3 (Push ups): "sets" must be a list with at least one set',
      'Workout 3 (2026-11-21): a workout with no exercises needs at least "title" or "notes"',
      'Workout 4 (2026-11-22): "exercises" must be the list of exercises',
    ]);
  });

  it('acepta una sesión sin ejercicios si tiene título o notas', () => {
    const parsed = parseImportFile(
      file([{ date: '2026-08-30', title: 'Gym - legs', exercises: [] }]),
    );
    expect(parsed.days).toEqual([
      { date: '2026-08-30', title: 'Gym - legs', notes: [], entries: [] },
    ]);
  });

  it('respeta el nombre que trae el archivo, aunque el ejercicio solo tenga distancia', async () => {
    const db = await createMigratedTestDb();
    const parsed = parseImportFile(
      file([
        {
          date: '2026-11-27',
          exercises: [
            { name: 'Caminata', sets: [{ distanceKm: 3 }] },
            { name: 'Triceps', sets: [{ weightKg: 8, reps: 10 }] },
          ],
        },
      ]),
    );
    const plan = await planImport(db, parsed);
    expect(plan.newExercises).toEqual(['Caminata']);
    await applyImport(db, plan);

    expect(await findExerciseByName(db, 'Caminata')).toMatchObject({ kind: 'cardio', category: 'cardio' });
    const [workout] = await listWorkoutDetails(db);
    // El alias del catálogo sigue valiendo: "Triceps" es "Overhead triceps extension".
    expect(workout.exercises.map((e) => [e.exercise.name, e.label])).toEqual([
      ['Caminata', null],
      ['Overhead triceps extension', null],
    ]);
  });

  it('omite las sesiones de fechas que ya existen en la app', async () => {
    const db = await createMigratedTestDb();
    const json = file([
      { date: '2026-11-26', exercises: [{ name: 'Biceps', sets: [{ weightKg: 10, reps: 10 }] }] },
      { date: '2026-11-27', exercises: [{ name: 'Biceps', sets: [{ weightKg: 10, reps: 10 }] }] },
    ]);
    expect(await applyImport(db, await planImport(db, parseImportFile(json)))).toMatchObject({
      workouts: 2,
      sets: 2,
    });
    const again = await planImport(db, parseImportFile(json));
    expect(again.days.map((day) => day.status)).toEqual(['duplicate', 'duplicate']);
    expect(await applyImport(db, again)).toMatchObject({ workouts: 0, sets: 0 });
  });
});

describe.skipIf(REAL_NOTES === null)('archivo generado desde las notas', () => {
  const generated = toImportFile(parseNotes(NOTES, '2026-11-29'));
  const text = formatImportFile(generated);

  it('es JSON válido con una línea por ejercicio y los nombres definitivos', () => {
    expect(JSON.parse(text)).toEqual(generated);
    expect(text).toContain(
      '        { "name": "Dumbbell curl", "sets": [{ "weightKg": 10, "reps": 10 }, { "weightKg": 10, "reps": 10 }, { "weightKg": 10, "reps": 10 }] }',
    );
    expect(text).toMatch(/ {6}"title": "[^"]+",\n {6}"exercises": \[\]/);
    const names = new Set(generated.workouts.flatMap((w) => w.exercises.map((e) => e.name)));
    expect(names.has('Overhead triceps extension')).toBe(true);
    expect(names.has('Triceps')).toBe(false);
    expect(names.has('Triceps overhead')).toBe(false);
  });

  it('importarlo deja la base igual que importar las notas', async () => {
    const fromNotes = await createMigratedTestDb();
    await applyImport(fromNotes, await planImport(fromNotes, parseNotes(NOTES, '2026-11-29')));

    const fromFile = await createMigratedTestDb();
    const summary = await applyImport(fromFile, await planImport(fromFile, parseImportFile(text)));
    expect(summary).toMatchObject({ workouts: 55, sets: 417 });
    expect(await listExercises(fromFile)).toHaveLength(19);

    const when = new Date(2026, 10, 30);
    expect(await exportBackup(fromFile, when)).toEqual(await exportBackup(fromNotes, when));
  });

  it('no se confunde con un respaldo, y restaurarlo como tal se rechaza', () => {
    expect(isBackupFile(text)).toBe(false);
    expect(() => parseBackup(text)).toThrow('it is not a backup');
  });

  it('volver a generarlo desde lo leído da el mismo archivo', () => {
    const reread = toImportFile(parseImportFile(text));
    expect(formatImportFile(reread)).toBe(text);
    expect(reread satisfies ImportFile).toEqual(generated);
  });
});

describe('dificultad y medias repeticiones', () => {
  it('se conservan al volver a escribir el archivo', () => {
    const text = formatImportFile({
      app: 'fit-tracker',
      type: 'import',
      version: 1,
      workouts: [
        {
          date: '2021-01-02',
          notes: ['Fecha aproximada'],
          exercises: [
            { name: 'Pull ups', sets: [{ reps: 4.5 }] },
            { name: 'Push ups', difficulty: 8.5, sets: [{ reps: 14 }, { reps: 14 }] },
            { name: 'Pull ups', label: 'banda negra', difficulty: 9, sets: [{ weightKg: 10, reps: 9, bandReps: 1 }] },
          ],
        },
      ],
    });
    expect(text).toContain('{ "name": "Push ups", "difficulty": 8.5, "sets": [{ "reps": 14 }, { "reps": 14 }] }');
    expect(text).toContain('{ "name": "Pull ups", "label": "banda negra", "difficulty": 9, "sets": [');
    expect(formatImportFile(toImportFile(parseImportFile(text)))).toBe(text);
  });
});

describe('definiciones de ejercicios', () => {
  const plankFirstWeighted = (definitions?: unknown) =>
    file(
      [
        {
          date: '2022-05-03',
          exercises: [
            { name: 'Plank', sets: [{ weightKg: 10, reps: 5 }] },
            { name: 'Bench press', sets: [{ reps: 10 }] },
            { name: 'Pull ups', sets: [{ weightKg: 10, reps: 8 }] },
          ],
        },
      ],
      definitions ? { exerciseDefinitions: definitions } : {},
    );

  it('un ejercicio nuevo se crea como dice su definición y no según sus series', async () => {
    const guessed = await createMigratedTestDb();
    await applyImport(guessed, await planImport(guessed, parseImportFile(plankFirstWeighted())));
    // Sin definición se deduce de la primera sesión: aquí, mal.
    expect(await findExerciseByName(guessed, 'Plank')).toMatchObject({ kind: 'strength', usesWeight: true });
    expect(await findExerciseByName(guessed, 'Bench press')).toMatchObject({ category: 'calistenia' });

    const db = await createMigratedTestDb();
    const plan = await planImport(
      db,
      parseImportFile(
        plankFirstWeighted([
          { name: 'Plank', kind: 'timed', category: 'calisthenics' },
          { name: 'bench press', kind: 'strength', category: 'strength', usesWeight: true, restSeconds: 180 },
          // Pull ups ya existe (catálogo): su definición no cambia nada.
          { name: 'Pull ups', kind: 'cardio', category: 'cardio' },
        ]),
      ),
    );
    expect(plan.newExercises).toEqual(['Plank', 'bench press']);
    expect(plan.days[0].exercises).toEqual([
      { kind: 'timed', usesWeight: false },
      { kind: 'strength', usesWeight: true },
      { kind: 'strength', usesWeight: false },
    ]);
    await applyImport(db, plan);

    expect(await findExerciseByName(db, 'Plank')).toMatchObject({
      kind: 'timed',
      category: 'calistenia',
      usesWeight: false,
      restSeconds: 120,
    });
    expect(await findExerciseByName(db, 'Bench press')).toMatchObject({
      name: 'bench press',
      category: 'fuerza',
      usesWeight: true,
      restSeconds: 180,
    });
    expect(await findExerciseByName(db, 'Pull ups')).toMatchObject({ kind: 'strength', category: 'calistenia' });
  });

  it('valida las definiciones', () => {
    expect(
      problemsOf(
        plankFirstWeighted([
          // Las categorías en español ya no valen en el archivo.
          { name: 'Plank', kind: 'tiempo', category: 'calistenia', usesWeight: 'no', restSeconds: 900, extra: 1 },
          { kind: 'timed', category: 'strength' },
          { name: 'Dips', kind: 'strength', category: 'calisthenics' },
          { name: 'dips', kind: 'strength', category: 'calisthenics' },
          { name: 'Squat jumps', kind: 'strength', category: 'fuerza' },
        ]),
      ),
    ).toEqual([
      'Definition 1 (Plank): unknown field "extra" (allowed: name, kind, category, usesWeight, usesBand, restSeconds)',
      'Definition 1 (Plank): "kind" must be one of: strength, timed, cardio',
      'Definition 1 (Plank): "category" must be one of: strength, calisthenics, cardio',
      'Definition 1 (Plank): "usesWeight" must be true or false',
      'Definition 1 (Plank): "restSeconds" must be a whole number between 0 and 600',
      'Definition 2: is missing "name", the name of the exercise',
      'Definition 4 (dips): the exercise is defined twice',
      'Definition 5 (Squat jumps): "category" must be one of: strength, calisthenics, cardio',
    ]);
  });

  it('se escriben una por línea, antes de las sesiones, y se conservan al releer', () => {
    const text = formatImportFile(
      toImportFile(
        parseImportFile(
          plankFirstWeighted([
            { name: 'Plank', kind: 'timed', category: 'calisthenics' },
            { name: 'Bench press', kind: 'strength', category: 'strength', usesWeight: true },
            { name: 'Rowing', kind: 'cardio', category: 'cardio' },
          ]),
        ),
      ),
    );
    expect(text).toContain(
      '  "exerciseDefinitions": [\n' +
        '    { "name": "Plank", "kind": "timed", "category": "calisthenics" },\n' +
        '    { "name": "Bench press", "kind": "strength", "category": "strength", "usesWeight": true },\n' +
        '    { "name": "Rowing", "kind": "cardio", "category": "cardio" }\n' +
        '  ],\n  "workouts": [',
    );
    // Dentro de la app las categorías siguen siendo las de la base.
    expect(parseImportFile(text).definitions?.map((d) => d.category)).toEqual(['calistenia', 'fuerza', 'cardio']);
    expect(formatImportFile(toImportFile(parseImportFile(text)))).toBe(text);
  });
});
