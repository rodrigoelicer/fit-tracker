/**
 * Prueba de punta a punta con las notas reales del usuario: se importan y se comprueba que las
 * estadísticas y la sesión en curso dan lo mismo que el cálculo hecho a mano sobre esas notas.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { summarizeSets } from '@/domain/format';
import { applyImport, planImport } from '@/domain/notes-import';
import { parseNotes } from '@/domain/notes-parser';

import type { Db } from './database';
import { findExerciseByName, listWorkoutDetails } from './repo';
import { completeSet, finishWorkout, getActiveWorkout, listRoutines, startWorkout } from './session';
import { getExerciseSeries, getMonthComparison, listExerciseSummaries } from './stats';
import { createMigratedTestDb } from './testing';

const TODAY = '2026-11-29';
const NOTES = readFileSync(new URL('../domain/__fixtures__/notas.txt', import.meta.url), 'utf8');

async function importedDb(): Promise<Db> {
  const db = await createMigratedTestDb();
  await applyImport(db, await planImport(db, parseNotes(NOTES, TODAY)));
  return db;
}

describe('historial real importado', () => {
  it('la tarjeta mensual compara noviembre con octubre al mismo día', async () => {
    const db = await importedDb();
    const comparison = await getMonthComparison(db, TODAY, TODAY);

    expect(comparison.partial).toBe(true);
    expect(comparison.current).toEqual({ from: '2026-11-01', to: '2026-11-29' });
    expect(comparison.previous).toEqual({ from: '2026-10-01', to: '2026-10-29' });
    expect(
      comparison.lines.map((line) => [line.label, line.unit, line.current, line.previous]),
    ).toEqual([
      ['Días entrenados', 'días', 15, 16],
      ['Volumen con peso', 'kg', 6115.5, 4882],
      ['Pull ups sin banda', 'reps', 77, 138],
      ['Push ups', 'reps', 97, 92],
      ['Trote', 'km', 21.4, 18],
    ]);
  });

  it('un mes pasado se compara completo contra el anterior completo', async () => {
    const db = await importedDb();
    const october = await getMonthComparison(db, '2026-10-15', TODAY);
    expect(october.partial).toBe(false);
    expect(october.current).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(october.previous).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    const days = october.lines.find((line) => line.key === 'days');
    expect([days?.current, days?.previous]).toEqual([17, 12]);
    // En septiembre hubo bici (solo minutos) y en octubre no: la línea aparece igual.
    const bike = october.lines.find((line) => line.label === 'Bici');
    expect([bike?.unit, bike?.current, bike?.previous]).toEqual(['min', 0, 90]);
  });

  it('la serie por ejercicio muestra el progreso desde julio', async () => {
    const db = await importedDb();
    const biceps = (await findExerciseByName(db, 'Biceps'))!;
    const series = await getExerciseSeries(db, biceps.id);
    expect(series).toHaveLength(30);
    expect(series[0]).toMatchObject({ date: '2026-07-23', topWeightKg: 4.5, volumeKg: 135 });
    expect(series.at(-1)).toMatchObject({ date: '2026-11-27', topWeightKg: 10, volumeKg: 300 });

    // "Triceps" de julio y agosto es el mismo ejercicio que "Triceps overhead".
    const triceps = (await findExerciseByName(db, 'Triceps overhead'))!;
    const tricepsSeries = await getExerciseSeries(db, triceps.id);
    expect(tricepsSeries[0]).toMatchObject({ date: '2026-07-23', topWeightKg: 2.5 });
    expect(tricepsSeries.at(-1)).toMatchObject({ date: '2026-11-27', topWeightKg: 11.5 });

    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;
    const october12 = (await getExerciseSeries(db, pullUps.id)).find((p) => p.date === '2026-10-12');
    expect(october12).toMatchObject({ sets: 5, reps: 21, bandReps: 21, bestReps: 10 });

    const summaries = await listExerciseSummaries(db);
    expect(summaries).toHaveLength(19);
    expect(summaries[0].lastDate).toBe('2026-11-27');
  });

  it('el historial se lee en la misma notación que usaba el usuario', async () => {
    const db = await importedDb();
    const workouts = await listWorkoutDetails(db, { finishedOnly: true });
    expect(workouts).toHaveLength(55);
    const summaryOf = (date: string, name: string) => {
      const workout = workouts.find((w) => w.date === date)!;
      const entry = workout.exercises.find((e) => e.exercise.name === name)!;
      return summarizeSets(entry.sets, entry.exercise);
    };
    expect(summaryOf('2026-11-27', 'Triceps overhead')).toBe('11.5 kg ×10 ×3');
    expect(summaryOf('2026-10-11', 'Biceps')).toBe('9 kg ×10 ×2 · 10 kg ×10 ×1');
    expect(summaryOf('2026-10-12', 'Pull ups')).toBe('10 - 6 (+3) - 5 (+3) - (+9) - (+6)');
    expect(summaryOf('2026-09-12', 'Push ups')).toBe('×10 ×3');
    expect(summaryOf('2026-09-06', 'Glute')).toBe('35 kg');
    expect(summaryOf('2026-11-26', 'Dead hang')).toBe('60 s');
    expect(summaryOf('2026-10-10', 'Trote')).toBe('5.5 km');
  });

  it('propone las rutinas recientes y precarga la sesión con los valores de la última vez', async () => {
    const db = await importedDb();
    const routines = await listRoutines(db, 6);
    expect(routines.slice(0, 3).map((r) => [r.exerciseNames, r.lastDate, r.timesDone])).toEqual([
      [['Biceps', 'Hammer curls', 'Triceps overhead', 'Reverse wrist curl'], '2026-11-27', 5],
      [['Pull ups', 'Push ups', 'Dead hang'], '2026-11-26', 5],
      [['Trote'], '2026-11-24', 8],
    ]);

    const workoutId = await startWorkout(db, {
      fromWorkoutId: routines[0].lastWorkoutId,
      date: TODAY,
    });
    const active = (await getActiveWorkout(db))!;
    expect(active.id).toBe(workoutId);
    expect(active.exercises.map((e) => e.exercise.name)).toEqual(routines[0].exerciseNames);
    expect(active.exercises.every((e) => e.sets.length === 3 && e.sets.every((s) => !s.done))).toBe(
      true,
    );
    expect(active.exercises[2].sets[0]).toMatchObject({ weightKg: 11.5, reps: 10 });

    // Se hace una sola serie y se termina: lo no hecho se descarta y el día cuenta.
    const firstSet = active.exercises[0].sets[0];
    await completeSet(db, firstSet.id, { weightKg: 10, reps: 12 });
    expect(await finishWorkout(db, workoutId)).toBe('finished');
    expect(await getActiveWorkout(db)).toBeNull();

    const [today] = await listWorkoutDetails(db, { from: TODAY });
    expect(today.exercises).toHaveLength(1);
    expect(summarizeSets(today.exercises[0].sets, today.exercises[0].exercise)).toBe('10 kg ×12 ×1');
    const comparison = await getMonthComparison(db, TODAY, TODAY);
    expect(comparison.lines[0]).toMatchObject({ current: 16, previous: 16 });
    expect(comparison.lines[1]).toMatchObject({ current: 6235.5 });
  });
});
