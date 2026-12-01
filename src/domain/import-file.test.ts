import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { exportBackup, parseBackup } from '@/db/backup';
import { findExerciseByName, listExercises, listWorkoutDetails } from '@/db/repo';
import { createMigratedTestDb } from '@/db/testing';

import {
  formatImportFile,
  isImportFileError,
  parseImportFile,
  toImportFile,
  type ImportFile,
} from './import-file';
import { applyImport, planImport } from './notes-import';
import { parseNotes } from './notes-parser';

const NOTES = readFileSync(new URL('./__fixtures__/notas.txt', import.meta.url), 'utf8');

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
      'El archivo no se pudo leer: no es un JSON válido.',
    ]);
    expect(problemsOf('[]')[0]).toContain('no es de Fit Tracker');
    expect(problemsOf(JSON.stringify({ app: 'fit-tracker', version: 1, workouts: [] }))[0]).toContain(
      '"type": "import"',
    );
    expect(
      problemsOf(JSON.stringify({ app: 'fit-tracker', type: 'import', version: 2, workouts: [] }))[0],
    ).toContain('versión');
    expect(problemsOf(file([]))).toEqual(['El archivo no trae sesiones ni notas.']);
  });

  it('reconoce un respaldo y manda a restaurarlo', async () => {
    const db = await createMigratedTestDb();
    const backup = JSON.stringify(await exportBackup(db, new Date(2026, 10, 30)));
    expect(problemsOf(backup)).toEqual([
      'Este archivo es un respaldo completo. Se restaura desde Ajustes → Restaurar respaldo.',
    ]);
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
      'Sesión 1: «date» debe ser una fecha real con formato AAAA-MM-DD, por ejemplo "2026-11-27"',
      'Sesión 2 (2026-11-20): no se reconoce «titulo» (se aceptan: date, title, notes, exercises)',
      'Sesión 2 (2026-11-20), ejercicio 1 (Pull ups): «difficulty» debe ser un número mayor que 0 y hasta 10',
      'Sesión 2 (2026-11-20), ejercicio 1 (Pull ups), serie 1: «reps» debe ser un número entero o terminar en .5',
      'Sesión 2 (2026-11-20), ejercicio 1 (Pull ups), serie 2: no se reconoce «weight» (se aceptan: weightKg, reps, bandReps, durationS, distanceKm)',
      'Sesión 2 (2026-11-20), ejercicio 1 (Pull ups), serie 3: no trae ningún dato (se aceptan: weightKg, reps, bandReps, durationS, distanceKm)',
      'Sesión 2 (2026-11-20), ejercicio 1 (Pull ups), serie 4: «reps» debe ser un número mayor o igual a 0',
      'Sesión 2 (2026-11-20), ejercicio 1 (Pull ups), serie 5: «durationS» debe ser un número entero',
      'Sesión 2 (2026-11-20), ejercicio 2: le falta «name», el nombre del ejercicio',
      'Sesión 2 (2026-11-20), ejercicio 3 (Push ups): «sets» debe ser una lista con al menos una serie',
      'Sesión 3 (2026-11-21): una sesión sin ejercicios necesita al menos «title» o «notes»',
      'Sesión 4 (2026-11-22): «exercises» debe ser la lista de ejercicios',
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
    // El alias del catálogo sigue valiendo: "Triceps" es "Triceps overhead".
    expect(workout.exercises.map((e) => [e.exercise.name, e.label])).toEqual([
      ['Caminata', null],
      ['Triceps overhead', null],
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

describe('archivo generado desde las notas', () => {
  const generated = toImportFile(parseNotes(NOTES, '2026-11-29'));
  const text = formatImportFile(generated);

  it('es JSON válido con una línea por ejercicio y los nombres definitivos', () => {
    expect(JSON.parse(text)).toEqual(generated);
    expect(text).toContain(
      '        { "name": "Biceps", "sets": [{ "weightKg": 10, "reps": 10 }, { "weightKg": 10, "reps": 10 }, { "weightKg": 10, "reps": 10 }] }',
    );
    expect(text).toContain('      "title": "Gym - legs",\n      "exercises": []');
    const names = new Set(generated.workouts.flatMap((w) => w.exercises.map((e) => e.name)));
    expect(names.has('Triceps overhead')).toBe(true);
    expect(names.has('Triceps')).toBe(false);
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

  it('si se elige en Restaurar respaldo, se explica dónde va', () => {
    expect(() => parseBackup(text)).toThrow('Ajustes → Importar desde un archivo');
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
          { name: 'Plank', kind: 'timed', category: 'calistenia' },
          { name: 'bench press', kind: 'strength', category: 'fuerza', usesWeight: true, restSeconds: 180 },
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
          { name: 'Plank', kind: 'tiempo', category: 'calistenia', usesWeight: 'no', restSeconds: 900, extra: 1 },
          { kind: 'timed', category: 'fuerza' },
          { name: 'Dips', kind: 'strength', category: 'calistenia' },
          { name: 'dips', kind: 'strength', category: 'calistenia' },
        ]),
      ),
    ).toEqual([
      'Definición 1 (Plank): no se reconoce «extra» (se aceptan: name, kind, category, usesWeight, usesBand, restSeconds)',
      'Definición 1 (Plank): «kind» debe ser uno de: strength, timed, cardio',
      'Definición 1 (Plank): «usesWeight» debe ser true o false',
      'Definición 1 (Plank): «restSeconds» debe ser un número entero entre 0 y 600',
      'Definición 2: le falta «name», el nombre del ejercicio',
      'Definición 4 (dips): el ejercicio está definido dos veces',
    ]);
  });

  it('se escriben una por línea, antes de las sesiones, y se conservan al releer', () => {
    const text = formatImportFile(
      toImportFile(
        parseImportFile(
          plankFirstWeighted([
            { name: 'Plank', kind: 'timed', category: 'calistenia' },
            { name: 'Bench press', kind: 'strength', category: 'fuerza', usesWeight: true },
          ]),
        ),
      ),
    );
    expect(text).toContain(
      '  "exerciseDefinitions": [\n' +
        '    { "name": "Plank", "kind": "timed", "category": "calistenia" },\n' +
        '    { "name": "Bench press", "kind": "strength", "category": "fuerza", "usesWeight": true }\n' +
        '  ],\n  "workouts": [',
    );
    expect(formatImportFile(toImportFile(parseImportFile(text)))).toBe(text);
  });
});
