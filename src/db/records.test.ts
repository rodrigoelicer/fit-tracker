import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { applyImport, planImport } from '@/domain/notes-import';
import { parseNotes } from '@/domain/notes-parser';

import type { Db } from './database';
import {
  beatenMetric,
  formatRecordValue,
  getExerciseBests,
  listRecordEvents,
  recordLabel,
  recordMetricsFor,
  type ExerciseBests,
} from './records';
import {
  addSet,
  addWorkoutExercise,
  createExercise,
  createWorkout,
  findExerciseByName,
  type NewExercise,
} from './repo';
import type { SetValues } from './types';
import { createMigratedTestDb } from './testing';

const TODAY = '2026-11-29';
const NOTES = readFileSync(new URL('../domain/__fixtures__/notas.txt', import.meta.url), 'utf8');

const EMPTY: ExerciseBests = { weight: null, reps: null, duration: null, distance: null, pace: null };

type SetSpec = SetValues & { done?: boolean };

async function log(db: Db, exerciseId: number, date: string, sets: SetSpec[]): Promise<number> {
  const workoutId = await createWorkout(db, { date, finishedAt: `${date}T10:00:00.000Z` });
  const we = await addWorkoutExercise(db, workoutId, exerciseId);
  for (const { done, ...values } of sets) await addSet(db, we, values, { done });
  return workoutId;
}

async function exercise(db: Db, input: Partial<NewExercise> & { name: string }) {
  return createExercise(db, { kind: 'strength', category: 'fuerza', ...input });
}

describe('recordMetricsFor', () => {
  it('elige las métricas según el tipo', () => {
    expect(recordMetricsFor({ kind: 'strength', usesWeight: true })).toEqual(['weight']);
    expect(recordMetricsFor({ kind: 'strength', usesWeight: false })).toEqual(['reps']);
    expect(recordMetricsFor({ kind: 'timed', usesWeight: false })).toEqual(['duration']);
    expect(recordMetricsFor({ kind: 'cardio', usesWeight: false })).toEqual(['distance', 'pace']);
  });
});

describe('listRecordEvents', () => {
  it('la primera marca es línea base y no un récord; los empates tampoco cuentan', async () => {
    const db = await createMigratedTestDb();
    const curl = await exercise(db, { name: 'Curl x', usesWeight: true });
    await log(db, curl.id, '2026-01-01', [{ weightKg: 5, reps: 10 }]);
    expect(await listRecordEvents(db)).toEqual([]);
    await log(db, curl.id, '2026-01-02', [{ weightKg: 5, reps: 12 }]);
    expect(await listRecordEvents(db)).toEqual([]);
    const w3 = await log(db, curl.id, '2026-01-03', [{ weightKg: 4 }, { weightKg: 6 }, { weightKg: 6.5 }]);
    expect(await listRecordEvents(db)).toEqual([
      { workoutId: w3, date: '2026-01-03', exerciseId: curl.id, exerciseName: 'Curl x', metric: 'weight', value: 6.5, previous: 5 },
    ]);
  });

  it('peso sin repeticiones (máquinas) cuenta', async () => {
    const db = await createMigratedTestDb();
    const press = await exercise(db, { name: 'Prensa x', usesWeight: true });
    await log(db, press.id, '2026-01-01', [{ weightKg: 40 }]);
    await log(db, press.id, '2026-01-08', [{ weightKg: 45 }]);
    const events = await listRecordEvents(db, { exerciseId: press.id });
    expect(events.map((e) => [e.metric, e.value, e.previous])).toEqual([['weight', 45, 40]]);
  });

  it('las reps con banda nunca cuentan; las series sin reps o con 0 se ignoran', async () => {
    const db = await createMigratedTestDb();
    const pull = await exercise(db, { name: 'Dominadas x', usesBand: true });
    await log(db, pull.id, '2026-01-01', [{ reps: 5, bandReps: 3 }]);
    await log(db, pull.id, '2026-01-02', [{ reps: 0, bandReps: 20 }, { reps: null, bandReps: 30 }]);
    expect(await listRecordEvents(db)).toEqual([]);
    await log(db, pull.id, '2026-01-03', [{ reps: 6, bandReps: 1 }]);
    const events = await listRecordEvents(db);
    expect(events.map((e) => [e.date, e.metric, e.value, e.previous])).toEqual([
      ['2026-01-03', 'reps', 6, 5],
    ]);
  });

  it('las series planificadas se ignoran', async () => {
    const db = await createMigratedTestDb();
    const pull = await exercise(db, { name: 'Flexiones x' });
    await log(db, pull.id, '2026-01-01', [{ reps: 10 }]);
    await log(db, pull.id, '2026-01-02', [{ reps: 30, done: false }]);
    expect(await listRecordEvents(db)).toEqual([]);
    expect((await getExerciseBests(db, pull.id)).reps).toBe(10);
  });

  it('una sesión con solo series planificadas no cuenta como sesión', async () => {
    const db = await createMigratedTestDb();
    const pull = await exercise(db, { name: 'Flexiones y' });
    await log(db, pull.id, '2026-01-01', [{ reps: 10 }]);
    await log(db, pull.id, '2026-01-02', [{ reps: 11, done: false }]);
    const w3 = await log(db, pull.id, '2026-01-03', [{ reps: 11 }]);
    const events = await listRecordEvents(db);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ workoutId: w3, value: 11, previous: 10 });
  });

  it('un solo evento por sesión y métrica, aunque varias series la superen', async () => {
    const db = await createMigratedTestDb();
    const hang = await exercise(db, { name: 'Hang x', kind: 'timed', category: 'calistenia' });
    await log(db, hang.id, '2026-01-01', [{ durationS: 30 }]);
    await log(db, hang.id, '2026-01-02', [{ durationS: 35 }, { durationS: 50 }, { durationS: 40 }]);
    const events = await listRecordEvents(db);
    expect(events.map((e) => [e.metric, e.value, e.previous])).toEqual([['duration', 50, 30]]);
  });

  it('se recorre por fecha y luego por id de sesión, sin importar el orden de creación', async () => {
    const db = await createMigratedTestDb();
    const hang = await exercise(db, { name: 'Hang y', kind: 'timed', category: 'calistenia' });
    await log(db, hang.id, '2026-02-01', [{ durationS: 40 }]);
    await log(db, hang.id, '2026-01-01', [{ durationS: 20 }]); // creada después, es anterior
    const events = await listRecordEvents(db);
    expect(events.map((e) => [e.date, e.value, e.previous])).toEqual([['2026-02-01', 40, 20]]);
  });

  it('cardio: distancia y ritmo (menor es mejor)', async () => {
    const db = await createMigratedTestDb();
    const run = await exercise(db, { name: 'Correr x', kind: 'cardio', category: 'cardio' });
    await log(db, run.id, '2026-01-01', [{ distanceKm: 5, durationS: 1800 }]); // 360 s/km
    await log(db, run.id, '2026-01-02', [{ distanceKm: 4, durationS: 1600 }]); // 400: peor
    await log(db, run.id, '2026-01-03', [{ distanceKm: 5, durationS: 1500 }]); // 300: ritmo
    await log(db, run.id, '2026-01-04', [{ distanceKm: 6 }]); // sin tiempo: distancia pero no ritmo
    const events = await listRecordEvents(db);
    expect(events.map((e) => [e.date, e.metric, e.value, e.previous])).toEqual([
      ['2026-01-03', 'pace', 300, 360],
      ['2026-01-04', 'distance', 6, 5],
    ]);
  });

  it('cuenta sesiones en curso y filtra por ejercicio', async () => {
    const db = await createMigratedTestDb();
    const a = await exercise(db, { name: 'A x' });
    const b = await exercise(db, { name: 'B x' });
    await log(db, a.id, '2026-01-01', [{ reps: 5 }]);
    await log(db, b.id, '2026-01-01', [{ reps: 5 }]);
    const open = await createWorkout(db, { date: '2026-01-02' }); // sin finished_at
    const we = await addWorkoutExercise(db, open, a.id);
    await addSet(db, we, { reps: 9 });
    await log(db, b.id, '2026-01-02', [{ reps: 8 }]);
    expect((await listRecordEvents(db)).map((e) => e.exerciseName)).toEqual(['A x', 'B x']);
    expect((await listRecordEvents(db, { exerciseId: a.id })).map((e) => e.exerciseName)).toEqual(['A x']);
  });
});

describe('peso agregado y medias repeticiones', () => {
  it('en pull ups con peso el récord sigue siendo de reps; el peso agregado no genera récords', async () => {
    const db = await createMigratedTestDb();
    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;
    await log(db, pullUps.id, '2026-01-01', [{ reps: 10 }]);
    // Más peso con menos reps: no es récord ni de peso ni de reps.
    await log(db, pullUps.id, '2026-01-02', [{ weightKg: 10, reps: 6 }, { weightKg: 20, reps: 3 }]);
    expect(await listRecordEvents(db)).toEqual([]);
    // Media repetición más que el mejor: es récord, aunque la serie lleve peso.
    const w3 = await log(db, pullUps.id, '2026-01-03', [{ weightKg: 5, reps: 10.5 }]);
    const w4 = await log(db, pullUps.id, '2026-01-04', [{ reps: 11 }]);
    const events = await listRecordEvents(db, { exerciseId: pullUps.id });
    expect(events.map((e) => [e.workoutId, e.metric, e.value, e.previous])).toEqual([
      [w3, 'reps', 10.5, 10],
      [w4, 'reps', 11, 10.5],
    ]);

    const bests = await getExerciseBests(db, pullUps.id, w4);
    expect(bests.reps).toBe(10.5);
    const pull = { kind: 'strength', usesWeight: false } as const;
    expect(beatenMetric({ weightKg: 30, reps: 5 }, pull, bests)).toBeNull();
    expect(beatenMetric({ reps: 11 }, pull, bests)).toBe('reps');
    expect(beatenMetric({ reps: 10.5 }, pull, bests)).toBeNull();
    expect(formatRecordValue('reps', 10.5)).toBe('10.5 reps');
  });

  it('un dead hang con peso sigue midiendo el tiempo', async () => {
    const db = await createMigratedTestDb();
    const hang = (await findExerciseByName(db, 'Dead hang'))!;
    await log(db, hang.id, '2026-01-01', [{ durationS: 60 }]);
    await log(db, hang.id, '2026-01-02', [{ weightKg: 10, durationS: 40 }]);
    await log(db, hang.id, '2026-01-03', [{ weightKg: 10, durationS: 65 }]);
    const events = await listRecordEvents(db, { exerciseId: hang.id });
    expect(events.map((e) => [e.metric, e.value, e.previous])).toEqual([['duration', 65, 60]]);
  });
});

describe('getExerciseBests', () => {
  it('mejor por métrica, null sin valor, y excluye una sesión', async () => {
    const db = await createMigratedTestDb();
    const curl = await exercise(db, { name: 'Curl y', usesWeight: true });
    expect(await getExerciseBests(db, curl.id)).toEqual(EMPTY);
    await log(db, curl.id, '2026-01-01', [{ weightKg: 5 }]);
    const w2 = await log(db, curl.id, '2026-01-02', [{ weightKg: 7 }]);
    expect((await getExerciseBests(db, curl.id)).weight).toBe(7);
    expect((await getExerciseBests(db, curl.id, w2)).weight).toBe(5);

    const run = await exercise(db, { name: 'Correr y', kind: 'cardio', category: 'cardio' });
    await log(db, run.id, '2026-01-01', [
      { distanceKm: 5, durationS: 1800 },
      { distanceKm: 3, durationS: 900 },
    ]);
    expect(await getExerciseBests(db, run.id)).toMatchObject({ distance: 5, pace: 300 });
  });
});

describe('beatenMetric', () => {
  const strengthW = { kind: 'strength', usesWeight: true } as const;
  const strength = { kind: 'strength', usesWeight: false } as const;
  const timed = { kind: 'timed', usesWeight: false } as const;
  const cardio = { kind: 'cardio', usesWeight: false } as const;

  it('fuerza con peso', () => {
    const bests = { ...EMPTY, weight: 10 };
    expect(beatenMetric({ weightKg: 11 }, strengthW, bests)).toBe('weight');
    expect(beatenMetric({ weightKg: 10 }, strengthW, bests)).toBeNull();
    expect(beatenMetric({ weightKg: 11 }, strengthW, EMPTY)).toBeNull();
  });

  it('fuerza sin peso: solo reps sin ayuda', () => {
    const bests = { ...EMPTY, reps: 10 };
    expect(beatenMetric({ reps: 11 }, strength, bests)).toBe('reps');
    expect(beatenMetric({ reps: 10, bandReps: 5 }, strength, bests)).toBeNull();
    expect(beatenMetric({ reps: 0, bandReps: 30 }, strength, bests)).toBeNull();
    expect(beatenMetric({ reps: 11 }, strength, EMPTY)).toBeNull();
  });

  it('timed', () => {
    const bests = { ...EMPTY, duration: 40 };
    expect(beatenMetric({ durationS: 41 }, timed, bests)).toBe('duration');
    expect(beatenMetric({ durationS: 40 }, timed, bests)).toBeNull();
  });

  it('cardio: primero distancia, luego ritmo', () => {
    const bests = { ...EMPTY, distance: 5, pace: 360 };
    expect(beatenMetric({ distanceKm: 6, durationS: 1800 }, cardio, bests)).toBe('distance');
    expect(beatenMetric({ distanceKm: 5, durationS: 1500 }, cardio, bests)).toBe('pace');
    expect(beatenMetric({ distanceKm: 5, durationS: 1800 }, cardio, bests)).toBeNull();
    expect(beatenMetric({ distanceKm: 4 }, cardio, bests)).toBeNull();
    expect(beatenMetric({ distanceKm: 5.5 }, cardio, { ...EMPTY, pace: 360 })).toBeNull();
    expect(beatenMetric({ distanceKm: 5, durationS: 1500 }, cardio, { ...EMPTY, distance: 5 })).toBeNull();
  });
});

describe('formato', () => {
  it('valores y etiquetas', () => {
    expect(formatRecordValue('weight', 11.5)).toBe('11.5 kg');
    expect(formatRecordValue('reps', 11)).toBe('11 reps');
    expect(formatRecordValue('duration', 60)).toBe('60 s');
    expect(formatRecordValue('distance', 5.5)).toBe('5.5 km');
    expect(formatRecordValue('pace', 342)).toBe('5:42 /km');
    expect(recordLabel('weight')).toBe('Peso máximo');
    expect(recordLabel('reps')).toBe('Mejor serie');
    expect(recordLabel('duration')).toBe('Mejor tiempo');
    expect(recordLabel('distance')).toBe('Más distancia');
    expect(recordLabel('pace')).toBe('Mejor ritmo');
  });
});

describe('historial real importado', () => {
  async function importedDb(): Promise<Db> {
    const db = await createMigratedTestDb();
    await applyImport(db, await planImport(db, parseNotes(NOTES, TODAY)));
    return db;
  }

  async function events(db: Db, name: string) {
    const found = (await findExerciseByName(db, name))!;
    const list = await listRecordEvents(db, { exerciseId: found.id });
    return { found, list, brief: list.map((e) => [e.date, e.metric, e.value, e.previous]) };
  }

  it('Biceps: tres récords de peso', async () => {
    const { brief } = await events(await importedDb(), 'Biceps');
    expect(brief).toEqual([
      ['2026-07-26', 'weight', 8, 4.5],
      ['2026-09-07', 'weight', 9, 8],
      ['2026-09-21', 'weight', 10, 9],
    ]);
  });

  it('Triceps overhead: el último es el del 18 de noviembre', async () => {
    const { list } = await events(await importedDb(), 'Triceps overhead');
    expect(list.at(-1)).toMatchObject({ date: '2026-11-18', metric: 'weight', value: 11.5, previous: 10 });
  });

  it('Pull ups: dos récords de reps sin banda', async () => {
    const { brief } = await events(await importedDb(), 'Pull ups');
    expect(brief).toEqual([
      ['2026-10-12', 'reps', 10, 8],
      ['2026-11-01', 'reps', 11, 10],
    ]);
  });

  it('Dead hang: dos récords de duración', async () => {
    const { brief } = await events(await importedDb(), 'Dead hang');
    expect(brief).toEqual([
      ['2026-11-06', 'duration', 40, 30],
      ['2026-11-26', 'duration', 60, 40],
    ]);
  });

  it('Trote: un récord de distancia y ninguno de ritmo', async () => {
    const { brief } = await events(await importedDb(), 'Trote');
    expect(brief).toEqual([['2026-10-10', 'distance', 5.5, 5]]);
  });

  it('los mejores actuales', async () => {
    const db = await importedDb();
    const biceps = (await findExerciseByName(db, 'Biceps'))!;
    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;
    expect((await getExerciseBests(db, biceps.id)).weight).toBe(10);
    expect((await getExerciseBests(db, pullUps.id)).reps).toBe(11);
  });
});
