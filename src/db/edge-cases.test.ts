/**
 * Casos límite: un historial de dos años (que ninguna consulta crezca con la cantidad de
 * sesiones), cambios de año y una sesión que cruza la medianoche.
 */
import { describe, expect, it } from 'vitest';

import { addDays } from '@/domain/dates';

import { getConsistency } from './consistency';
import type { Db } from './database';
import { listRecordEvents } from './records';
import {
  addSet,
  addWorkoutExercise,
  createWorkout,
  findExerciseByName,
  listWorkoutDetails,
} from './repo';
import { completeSet, finishWorkout, getActiveWorkout, listRoutines, startWorkout } from './session';
import { comparisonRanges, getExerciseSeries, getMonthComparison, listExerciseSummaries } from './stats';
import { createMigratedTestDb } from './testing';

/** Envuelve la base para contar cuántas consultas hace una operación. */
function counting(db: Db): { db: Db; count: () => number; reset: () => void } {
  let queries = 0;
  const wrapped: Db = {
    execAsync: (sql) => (queries++, db.execAsync(sql)),
    runAsync: (sql, params) => (queries++, db.runAsync(sql, params)),
    getFirstAsync: (sql, params) => (queries++, db.getFirstAsync(sql, params)),
    getAllAsync: (sql, params) => (queries++, db.getAllAsync(sql, params)),
    withTransactionAsync: (task) => db.withTransactionAsync(task),
  };
  return { db: wrapped, count: () => queries, reset: () => (queries = 0) };
}

/** Dos años de entrenamiento: fuerza, calistenia y trote alternados, unos 4 días por semana. */
async function seedTwoYears(db: Db, lastDay: string): Promise<number> {
  const id = async (name: string) => (await findExerciseByName(db, name))!.id;
  const strength = [await id('Dumbbell curl'), await id('Hammer curls'), await id('Overhead triceps extension')];
  const calisthenics = [await id('Pull ups'), await id('Push ups')];
  const run = await id('Running');
  let workouts = 0;
  await db.withTransactionAsync(async () => {
    for (let back = 730; back >= 0; back--) {
      if (back % 7 === 0 || back % 7 === 3 || back % 7 === 5) continue; // 3 días de descanso
      const date = addDays(lastDay, -back);
      const workoutId = await createWorkout(db, { date, finishedAt: `${date}T12:00:00` });
      workouts++;
      const kind = back % 3;
      if (kind === 0) {
        for (const exerciseId of strength) {
          const we = await addWorkoutExercise(db, workoutId, exerciseId);
          const weight = 5 + Math.floor((730 - back) / 60) * 0.5;
          for (let s = 0; s < 3; s++) await addSet(db, we, { weightKg: weight, reps: 10 });
        }
      } else if (kind === 1) {
        for (const exerciseId of calisthenics) {
          const we = await addWorkoutExercise(db, workoutId, exerciseId);
          for (let s = 0; s < 3; s++) await addSet(db, we, { reps: 10 - s, bandReps: s });
        }
      } else {
        const we = await addWorkoutExercise(db, workoutId, run);
        await addSet(db, we, { distanceKm: 4 + (back % 4) * 0.5, durationS: 1500 });
      }
    }
  });
  return workouts;
}

describe('historial de dos años', () => {
  it('ninguna pantalla hace más consultas por tener más sesiones', async () => {
    const TODAY = '2026-11-29';
    const base = await createMigratedTestDb();
    const workouts = await seedTwoYears(base, TODAY);
    expect(workouts).toBeGreaterThan(400);

    const { db, count, reset } = counting(base);
    const measure = async <T>(run: () => Promise<T>): Promise<[T, number]> => {
      reset();
      const result = await run();
      return [result, count()];
    };

    const [history, historyQueries] = await measure(() =>
      listWorkoutDetails(db, { finishedOnly: true }),
    );
    expect(history).toHaveLength(workouts);
    expect(historyQueries).toBeLessThanOrEqual(3);

    const [, monthQueries] = await measure(() => getMonthComparison(db, TODAY, TODAY));
    expect(monthQueries).toBeLessThanOrEqual(12);

    const [consistency, consistencyQueries] = await measure(() => getConsistency(db, TODAY));
    expect(consistency.weeks).toHaveLength(18);
    // Sesiones y notas del periodo, más los días entrenados y la primera nota de todo el historial
    // (para la racha y para el periodo completo): siempre 4, haya las sesiones que haya.
    expect(consistencyQueries).toBeLessThanOrEqual(4);

    const [records, recordQueries] = await measure(() => listRecordEvents(db));
    expect(records.length).toBeGreaterThan(0);
    expect(recordQueries).toBeLessThanOrEqual(3);

    const [, summaryQueries] = await measure(() => listExerciseSummaries(db));
    expect(summaryQueries).toBeLessThanOrEqual(3);

    const [routines, routineQueries] = await measure(() => listRoutines(db, 6));
    expect(routines.length).toBeGreaterThan(0);
    expect(routineQueries).toBeLessThanOrEqual(4);

    const biceps = (await findExerciseByName(base, 'Dumbbell curl'))!;
    const [series, seriesQueries] = await measure(() => getExerciseSeries(db, biceps.id));
    expect(series.length).toBeGreaterThan(100);
    expect(seriesQueries).toBeLessThanOrEqual(3);
  });
});

describe('cambios de año', () => {
  it('enero se compara con diciembre del año anterior', () => {
    expect(comparisonRanges('2027-01-10', '2027-01-10')).toEqual({
      current: { from: '2027-01-01', to: '2027-01-10' },
      previous: { from: '2026-12-01', to: '2026-12-10' },
      partial: true,
    });
    expect(comparisonRanges('2026-12-15', '2027-01-10')).toEqual({
      current: { from: '2026-12-01', to: '2026-12-31' },
      previous: { from: '2026-11-01', to: '2026-11-30' },
      partial: false,
    });
  });

  it('el mapa de calor y la tarjeta cuentan bien alrededor del año nuevo', async () => {
    const db = await createMigratedTestDb();
    const run = (await findExerciseByName(db, 'Running'))!;
    for (const date of ['2026-12-28', '2026-12-31', '2027-01-01', '2027-01-03']) {
      const workoutId = await createWorkout(db, { date, finishedAt: `${date}T12:00:00` });
      await addSet(db, await addWorkoutExercise(db, workoutId, run.id), { distanceKm: 5 });
    }
    const consistency = await getConsistency(db, '2027-01-03', 2);
    // La semana del lunes 28 de diciembre incluye los cuatro días, a ambos lados del año nuevo.
    expect(consistency.weeks.map((week) => [week.monday, week.trainedDays])).toEqual([
      ['2026-12-21', 0],
      ['2026-12-28', 4],
    ]);
    const january = await getMonthComparison(db, '2027-01-03', '2027-01-03');
    expect(january.lines.find((line) => line.key === 'days')).toMatchObject({
      current: 2,
      previous: 0,
    });
    const km = january.lines.find((line) => line.unit === 'km');
    expect([km?.current, km?.previous]).toEqual([10, 0]);
  });
});

describe('sesión que cruza la medianoche', () => {
  it('queda completa en el día en que empezó', async () => {
    const db = await createMigratedTestDb();
    const biceps = (await findExerciseByName(db, 'Dumbbell curl'))!;
    const started = new Date(2026, 10, 29, 23, 50); // 29 de noviembre, 23:50 hora local
    const afterMidnight = new Date(2026, 10, 30, 0, 20);

    const workoutId = await startWorkout(db, { exerciseIds: [biceps.id], now: started });
    const active = (await getActiveWorkout(db))!;
    expect(active.date).toBe('2026-11-29');
    await completeSet(db, active.exercises[0].sets[0].id, { weightKg: 10, reps: 10 }, afterMidnight);
    expect(await finishWorkout(db, workoutId, afterMidnight)).toBe('finished');

    const [workout] = await listWorkoutDetails(db);
    expect(workout.date).toBe('2026-11-29');
    const november = await getMonthComparison(db, '2026-11-30', '2026-11-30');
    expect(november.lines.find((line) => line.key === 'days')?.current).toBe(1);
    // El lunes 30 abre otra semana: el domingo 29 queda en la anterior.
    const consistency = await getConsistency(db, '2026-11-30', 2);
    const trained = consistency.weeks.flatMap((week) => week.days).filter((day) => day.category);
    expect(trained.map((day) => day.date)).toEqual(['2026-11-29']);
  });
});
