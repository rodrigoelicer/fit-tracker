import { describe, expect, it } from 'vitest';

import {
  addDayNote,
  addSet,
  adjustExerciseRest,
  addWorkoutExercise,
  createExercise,
  createWorkout,
  deleteWorkout,
  findExerciseByName,
  getSetting,
  getWorkoutDetail,
  listDayNotes,
  listExercises,
  listWorkoutDates,
  listWorkoutDetails,
  setSetting,
  updateExercise,
  updateSet,
} from './repo';
import { migrate } from './schema';
import { createMigratedTestDb } from './testing';

describe('esquema', () => {
  it('siembra el catálogo y se puede migrar dos veces sin duplicar', async () => {
    const db = await createMigratedTestDb();
    await migrate(db);
    const exercises = await listExercises(db);
    expect(exercises).toHaveLength(14);
    const pullUps = await findExerciseByName(db, 'pull ups');
    expect(pullUps).toMatchObject({
      name: 'Pull ups',
      kind: 'strength',
      category: 'calistenia',
      usesWeight: false,
      usesBand: true,
      restSeconds: 240,
    });
  });
});

describe('repo', () => {
  it('guarda y lee una sesión con ejercicios y series en orden', async () => {
    const db = await createMigratedTestDb();
    const biceps = (await findExerciseByName(db, 'Biceps'))!;
    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;

    const workoutId = await createWorkout(db, { date: '2026-11-27', finishedAt: '2026-11-27' });
    const first = await addWorkoutExercise(db, workoutId, biceps.id);
    const second = await addWorkoutExercise(db, workoutId, pullUps.id, 'con banda verde');
    await addSet(db, first, { weightKg: 10, reps: 10 });
    await addSet(db, first, { weightKg: 11.5, reps: 8 });
    const planned = await addSet(db, second, { reps: 9, bandReps: 1 }, { done: false });

    const detail = (await getWorkoutDetail(db, workoutId))!;
    expect(detail.date).toBe('2026-11-27');
    expect(detail.exercises.map((e) => e.exercise.name)).toEqual(['Biceps', 'Pull ups']);
    expect(detail.exercises[0].sets.map((s) => [s.position, s.weightKg, s.reps, s.done])).toEqual([
      [0, 10, 10, true],
      [1, 11.5, 8, true],
    ]);
    expect(detail.exercises[1].label).toBe('con banda verde');
    expect(detail.exercises[1].sets[0]).toMatchObject({ reps: 9, bandReps: 1, done: false });

    await updateSet(db, planned, { reps: 10, bandReps: null, done: true, doneAt: 'ahora' });
    const updated = (await getWorkoutDetail(db, workoutId))!;
    expect(updated.exercises[1].sets[0]).toMatchObject({
      reps: 10,
      bandReps: null,
      done: true,
      doneAt: 'ahora',
    });
  });

  it('filtra por fechas, deja fuera la sesión en curso y borra en cascada', async () => {
    const db = await createMigratedTestDb();
    const trote = (await findExerciseByName(db, 'Trote'))!;
    const october = await createWorkout(db, { date: '2026-10-14', finishedAt: '2026-10-14' });
    const november = await createWorkout(db, { date: '2026-11-04', finishedAt: '2026-11-04' });
    const inProgress = await createWorkout(db, { date: '2026-11-29', startedAt: 'x' });
    for (const id of [october, november, inProgress]) {
      const we = await addWorkoutExercise(db, id, trote.id);
      await addSet(db, we, { distanceKm: 5 });
    }

    expect((await listWorkoutDetails(db)).map((w) => w.id)).toEqual([inProgress, november, october]);
    expect(
      (await listWorkoutDetails(db, { from: '2026-11-01', finishedOnly: true })).map((w) => w.id),
    ).toEqual([november]);
    expect(await listWorkoutDates(db)).toEqual(['2026-10-14', '2026-11-04', '2026-11-29']);

    await deleteWorkout(db, october);
    const remaining = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sets');
    expect(remaining?.n).toBe(2);
  });

  it('crea y edita ejercicios, notas y ajustes', async () => {
    const db = await createMigratedTestDb();
    const glute = await createExercise(db, {
      name: ' Glute ',
      kind: 'strength',
      category: 'fuerza',
      usesWeight: true,
    });
    expect(glute).toMatchObject({ name: 'Glute', usesWeight: true, usesBand: false });
    await updateExercise(db, glute.id, { restSeconds: 90, usesBand: true });
    expect(await findExerciseByName(db, 'GLUTE')).toMatchObject({ restSeconds: 90, usesBand: true });

    await addDayNote(db, '2026-08-10', 'Sore knee ');
    expect(await listDayNotes(db)).toMatchObject([
      { date: '2026-08-10', text: 'Sore knee' },
    ]);

    expect(await getSetting(db, 'k')).toBeNull();
    await setSetting(db, 'k', 'a');
    await setSetting(db, 'k', 'b');
    expect(await getSetting(db, 'k')).toBe('b');
    await setSetting(db, 'k', null);
    expect(await getSetting(db, 'k')).toBeNull();
  });

  it('ajusta el descanso de forma acumulativa y dentro de sus límites', async () => {
    const db = await createMigratedTestDb();
    const biceps = (await findExerciseByName(db, 'Biceps'))!;
    expect(biceps.restSeconds).toBe(150);

    // Tres toques seguidos, sin releer entre medio: cada uno suma sobre el valor guardado.
    await Promise.all([
      adjustExerciseRest(db, biceps.id, 30),
      adjustExerciseRest(db, biceps.id, 30),
      adjustExerciseRest(db, biceps.id, 30),
    ]);
    expect((await findExerciseByName(db, 'Biceps'))!.restSeconds).toBe(240);

    await adjustExerciseRest(db, biceps.id, 9999);
    expect((await findExerciseByName(db, 'Biceps'))!.restSeconds).toBe(600);
    await adjustExerciseRest(db, biceps.id, -9999);
    expect((await findExerciseByName(db, 'Biceps'))!.restSeconds).toBe(0);
  });
});
