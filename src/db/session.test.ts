import { describe, expect, it } from 'vitest';

import type { Db } from './database';
import {
  addSet,
  addWorkoutExercise,
  createWorkout,
  deleteSet,
  findExerciseByName,
  getWorkout,
  getWorkoutDetail,
  updateSet,
  updateWorkout,
} from './repo';
import {
  addExerciseToWorkout,
  addPlannedSet,
  completeSet,
  discardWorkout,
  finishWorkout,
  getActiveWorkout,
  isEditingWorkout,
  lastPerformedSets,
  listRoutines,
  reopenWorkout,
  startWorkout,
  uncompleteSet,
} from './session';
import { createMigratedTestDb } from './testing';

async function ex(db: Db, name: string) {
  return (await findExerciseByName(db, name))!;
}

/** Sesión terminada con ejercicios (en el orden dado) y una serie hecha cada uno. */
async function pastWorkout(
  db: Db,
  date: string,
  names: string[],
  extra: { title?: string; values?: Record<string, object[]> } = {},
): Promise<number> {
  const id = await createWorkout(db, { date, title: extra.title, finishedAt: `${date}T10:00:00Z` });
  for (const name of names) {
    const we = await addWorkoutExercise(db, id, (await ex(db, name)).id);
    for (const values of extra.values?.[name] ?? [{ weightKg: 10, reps: 10 }]) {
      await addSet(db, we, values);
    }
  }
  return id;
}

const NOW = new Date(2026, 10, 29, 18, 30);

describe('startWorkout', () => {
  it('crea la sesión de hoy con fuente app y una serie vacía si no hay historial', async () => {
    const db = await createMigratedTestDb();
    const biceps = await ex(db, 'Dumbbell curl');
    const id = await startWorkout(db, { exerciseIds: [biceps.id], now: NOW });
    const detail = (await getWorkoutDetail(db, id))!;
    expect(detail).toMatchObject({ date: '2026-11-29', source: 'app', finishedAt: null });
    expect(detail.startedAt).toBe(NOW.toISOString());
    expect(detail.exercises).toHaveLength(1);
    expect(detail.exercises[0].sets).toHaveLength(1);
    expect(detail.exercises[0].sets[0]).toMatchObject({ done: false, weightKg: null, reps: null });
  });

  it('precarga series planificadas desde la última sesión de cada ejercicio', async () => {
    const db = await createMigratedTestDb();
    await pastWorkout(db, '2026-11-01', ['Dumbbell curl'], { values: { 'Dumbbell curl': [{ weightKg: 8, reps: 12 }] } });
    await pastWorkout(db, '2026-11-20', ['Dumbbell curl', 'Pull ups'], {
      values: {
        'Dumbbell curl': [{ weightKg: 10, reps: 10 }, { weightKg: 10, reps: 9 }],
        'Pull ups': [{ reps: 6, bandReps: 3 }],
      },
    });
    const biceps = await ex(db, 'Dumbbell curl');
    const pullUps = await ex(db, 'Pull ups');
    const dead = await ex(db, 'Dead hang');
    const id = await startWorkout(db, { exerciseIds: [biceps.id, pullUps.id, dead.id], now: NOW });
    const detail = (await getWorkoutDetail(db, id))!;
    expect(detail.exercises.map((e) => e.exercise.name)).toEqual(['Dumbbell curl', 'Pull ups', 'Dead hang']);
    expect(detail.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [10, 10, false],
      [10, 9, false],
    ]);
    expect(detail.exercises[1].sets.map((s) => [s.reps, s.bandReps, s.done])).toEqual([[6, 3, false]]);
    expect(detail.exercises[2].sets).toHaveLength(1);
  });

  it('las series precargadas de pull ups con peso agregado y medias reps lo conservan', async () => {
    const db = await createMigratedTestDb();
    await pastWorkout(db, '2026-11-20', ['Pull ups', 'Dead hang'], {
      values: {
        'Pull ups': [{ weightKg: 10, reps: 8.5 }, { weightKg: 10, reps: 7 }, { reps: 10.5 }],
        'Dead hang': [{ weightKg: 5, durationS: 30 }],
      },
    });
    const pullUps = await ex(db, 'Pull ups');
    const hang = await ex(db, 'Dead hang');
    expect(pullUps.usesWeight).toBe(false);
    const id = await startWorkout(db, { exerciseIds: [pullUps.id, hang.id], now: NOW });
    const detail = (await getWorkoutDetail(db, id))!;
    expect(detail.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [10, 8.5, false],
      [10, 7, false],
      [null, 10.5, false],
    ]);
    expect(detail.exercises[1].sets.map((s) => [s.weightKg, s.durationS])).toEqual([[5, 30]]);

    // Confirmarla tal cual no cambia nada; la siguiente planificada copia la última.
    await completeSet(db, detail.exercises[0].sets[0].id, { weightKg: 10, reps: 8.5 }, NOW);
    await addPlannedSet(db, detail.exercises[0].id);
    const after = (await getWorkoutDetail(db, id))!;
    expect(after.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [10, 8.5, true],
      [10, 7, false],
      [null, 10.5, false],
      [null, 10.5, false],
    ]);
  });

  it('copia título y ejercicios (sin etiquetas) desde otra sesión', async () => {
    const db = await createMigratedTestDb();
    const source = await createWorkout(db, { date: '2026-11-10', title: 'Brazos', finishedAt: 'x' });
    const biceps = await ex(db, 'Dumbbell curl');
    const running = await ex(db, 'Running');
    const we1 = await addWorkoutExercise(db, source, running.id, 'Maratón');
    await addSet(db, we1, { distanceKm: 5 });
    const we2 = await addWorkoutExercise(db, source, biceps.id);
    await addSet(db, we2, { weightKg: 9, reps: 10 });

    const id = await startWorkout(db, { fromWorkoutId: source, date: '2026-11-12', now: NOW });
    const detail = (await getWorkoutDetail(db, id))!;
    expect(detail.title).toBe('Brazos');
    expect(detail.date).toBe('2026-11-12');
    expect(detail.exercises.map((e) => [e.exercise.name, e.label])).toEqual([
      ['Running', null],
      ['Dumbbell curl', null],
    ]);
    expect(detail.exercises[0].sets[0]).toMatchObject({ distanceKm: 5, done: false });
  });

  it('falla si ya hay una sesión en curso', async () => {
    const db = await createMigratedTestDb();
    await startWorkout(db, { now: NOW });
    await expect(startWorkout(db, { now: NOW })).rejects.toThrow('A workout is already in progress');
  });
});

describe('getActiveWorkout', () => {
  it('devuelve la sesión sin terminar o null', async () => {
    const db = await createMigratedTestDb();
    expect(await getActiveWorkout(db)).toBeNull();
    await pastWorkout(db, '2026-11-01', ['Dumbbell curl']);
    expect(await getActiveWorkout(db)).toBeNull();
    const id = await startWorkout(db, { now: NOW });
    expect((await getActiveWorkout(db))?.id).toBe(id);
  });
});

describe('lastPerformedSets', () => {
  it('toma la sesión más reciente con series hechas y respeta la exclusión', async () => {
    const db = await createMigratedTestDb();
    const biceps = await ex(db, 'Dumbbell curl');
    await pastWorkout(db, '2026-11-01', ['Dumbbell curl'], { values: { 'Dumbbell curl': [{ weightKg: 8, reps: 12 }] } });
    const latest = await pastWorkout(db, '2026-11-20', ['Dumbbell curl'], {
      values: { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }] },
    });
    // Sesión más nueva con solo una serie planificada: no cuenta.
    const planned = await createWorkout(db, { date: '2026-11-25' });
    const we = await addWorkoutExercise(db, planned, biceps.id);
    await addSet(db, we, { weightKg: 99, reps: 1 }, { done: false });

    const sets = await lastPerformedSets(db, biceps.id);
    expect(sets).toEqual([{ weightKg: 10, reps: 10, bandReps: null, durationS: null, distanceKm: null }]);
    expect(sets[0]).not.toHaveProperty('id');
    expect(sets[0]).not.toHaveProperty('done');

    const before = await lastPerformedSets(db, biceps.id, latest);
    expect(before[0].weightKg).toBe(8);
    expect(await lastPerformedSets(db, (await ex(db, 'Running')).id)).toEqual([]);
  });
});

describe('series de la sesión', () => {
  it('addPlannedSet copia la última serie; completeSet y uncompleteSet cambian el estado', async () => {
    const db = await createMigratedTestDb();
    const id = await startWorkout(db, { exerciseIds: [(await ex(db, 'Dumbbell curl')).id], now: NOW });
    const we = (await getWorkoutDetail(db, id))!.exercises[0];
    const first = we.sets[0].id;

    await completeSet(db, first, { weightKg: 10, reps: 10 }, NOW);
    let detail = (await getWorkoutDetail(db, id))!;
    expect(detail.exercises[0].sets[0]).toMatchObject({
      weightKg: 10, reps: 10, done: true, doneAt: NOW.toISOString(),
    });

    const second = await addPlannedSet(db, we.id);
    detail = (await getWorkoutDetail(db, id))!;
    expect(detail.exercises[0].sets[1]).toMatchObject({ id: second, weightKg: 10, reps: 10, done: false });

    await uncompleteSet(db, first);
    detail = (await getWorkoutDetail(db, id))!;
    expect(detail.exercises[0].sets[0]).toMatchObject({ done: false, doneAt: null });
  });

  it('addExerciseToWorkout y addPlannedSet sin series previas dejan una serie vacía', async () => {
    const db = await createMigratedTestDb();
    const id = await startWorkout(db, { now: NOW });
    const we = await addExerciseToWorkout(db, id, (await ex(db, 'Squats')).id);
    const detail = (await getWorkoutDetail(db, id))!;
    expect(detail.exercises[0].id).toBe(we);
    expect(detail.exercises[0].sets).toHaveLength(1);
    const empty = await addWorkoutExercise(db, id, (await ex(db, 'Indoor cycling')).id);
    const setId = await addPlannedSet(db, empty);
    const after = (await getWorkoutDetail(db, id))!;
    expect(after.exercises[1].sets).toMatchObject([{ id: setId, done: false, weightKg: null }]);
  });
});

describe('finishWorkout', () => {
  it('descarta una sesión vacía', async () => {
    const db = await createMigratedTestDb();
    const id = await startWorkout(db, { exerciseIds: [(await ex(db, 'Dumbbell curl')).id], now: NOW });
    expect(await finishWorkout(db, id, NOW)).toBe('discarded');
    expect(await getWorkout(db, id)).toBeNull();
    expect(await getActiveWorkout(db)).toBeNull();
  });

  it('quita lo planificado y termina si queda algo', async () => {
    const db = await createMigratedTestDb();
    const id = await startWorkout(db, {
      exerciseIds: [(await ex(db, 'Dumbbell curl')).id, (await ex(db, 'Pull ups')).id],
      now: NOW,
    });
    const detail = (await getWorkoutDetail(db, id))!;
    await completeSet(db, detail.exercises[0].sets[0].id, { weightKg: 10, reps: 10 }, NOW);
    await addPlannedSet(db, detail.exercises[0].id);

    expect(await finishWorkout(db, id, NOW)).toBe('finished');
    const done = (await getWorkoutDetail(db, id))!;
    expect(done.finishedAt).toBe(NOW.toISOString());
    expect(done.exercises).toHaveLength(1);
    expect(done.exercises[0].sets).toHaveLength(1);
  });

  it('conserva una sesión sin series si tiene título o nota', async () => {
    const db = await createMigratedTestDb();
    const id = await createWorkout(db, { date: '2026-11-29', note: 'Descanso activo' });
    expect(await finishWorkout(db, id, NOW)).toBe('finished');
    expect((await getWorkout(db, id))?.finishedAt).toBe(NOW.toISOString());
  });
});

describe('reopenWorkout', () => {
  it('reabre una sesión terminada, salvo que haya otra en curso', async () => {
    const db = await createMigratedTestDb();
    const past = await pastWorkout(db, '2026-11-01', ['Dumbbell curl']);
    await reopenWorkout(db, past);
    expect((await getWorkout(db, past))?.finishedAt).toBeNull();
    await reopenWorkout(db, past); // ella misma está activa: no falla

    const other = await pastWorkout(db, '2026-11-02', ['Dumbbell curl']);
    await expect(reopenWorkout(db, other)).rejects.toThrow('A workout is already in progress');
  });
});

describe('editar una sesión ya guardada', () => {
  async function edited(db: Db) {
    const past = await pastWorkout(db, '2026-11-01', ['Dumbbell curl', 'Pull ups'], { title: 'Brazos' });
    await updateWorkout(db, past, { note: 'nota original' });
    const before = (await getWorkoutDetail(db, past))!;
    await reopenWorkout(db, past);
    return { past, before };
  }

  it('descartar deja la sesión exactamente como estaba, no la borra', async () => {
    const db = await createMigratedTestDb();
    const { past, before } = await edited(db);
    expect(await isEditingWorkout(db, past)).toBe(true);

    // Cambios de todo tipo: corregir una serie, borrar otra, agregar un ejercicio y cambiar la nota.
    const open = (await getActiveWorkout(db))!;
    await updateSet(db, open.exercises[0].sets[0].id, { reps: 99, weightKg: 1 });
    await deleteSet(db, open.exercises[1].sets[0].id);
    const squats = await ex(db, 'Squats');
    await addSet(db, await addWorkoutExercise(db, past, squats.id), { reps: 5 });
    await updateWorkout(db, past, { note: 'nota cambiada', title: 'Otro' });

    expect(await discardWorkout(db, past)).toBe('restored');
    expect(await getWorkoutDetail(db, past)).toEqual(before);
    expect(await getActiveWorkout(db)).toBeNull();
    expect(await isEditingWorkout(db, past)).toBe(false);
  });

  it('guardar conserva los cambios y la hora en que terminó originalmente', async () => {
    const db = await createMigratedTestDb();
    const { past, before } = await edited(db);
    const open = (await getActiveWorkout(db))!;
    await updateSet(db, open.exercises[0].sets[0].id, { reps: 12 });

    expect(await finishWorkout(db, past, new Date(2026, 11, 1, 10, 0))).toBe('finished');
    const after = (await getWorkoutDetail(db, past))!;
    expect(after.finishedAt).toBe(before.finishedAt);
    expect(after.exercises[0].sets[0].reps).toBe(12);
    expect(await isEditingWorkout(db, past)).toBe(false);
  });

  it('una sesión nueva en curso sí se borra al descartarla, aunque antes se haya editado otra', async () => {
    const db = await createMigratedTestDb();
    const { past } = await edited(db);
    await finishWorkout(db, past);

    const curl = await ex(db, 'Dumbbell curl');
    const fresh = await startWorkout(db, { exerciseIds: [curl.id] });
    await reopenWorkout(db, fresh); // ya está en curso: no cuenta como edición
    expect(await isEditingWorkout(db, fresh)).toBe(false);
    expect(await discardWorkout(db, fresh)).toBe('deleted');
    expect(await getWorkout(db, fresh)).toBeNull();
    expect(await getWorkout(db, past)).not.toBeNull();
  });
});

describe('listRoutines', () => {
  it('agrupa sesiones con los mismos ejercicios en distinto orden', async () => {
    const db = await createMigratedTestDb();
    await pastWorkout(db, '2026-11-01', ['Dumbbell curl', 'Pull ups'], { title: 'Brazos' });
    const latest = await pastWorkout(db, '2026-11-15', ['Pull ups', 'Dumbbell curl'], { title: 'Brazos y espalda' });
    await pastWorkout(db, '2026-11-10', ['Squats']);
    await createWorkout(db, { date: '2026-11-20', finishedAt: 'x' }); // sin ejercicios
    await startWorkout(db, { exerciseIds: [(await ex(db, 'Running')).id], now: NOW }); // en curso

    const routines = await listRoutines(db);
    expect(routines).toHaveLength(2);
    const biceps = (await ex(db, 'Dumbbell curl')).id;
    const pullUps = (await ex(db, 'Pull ups')).id;
    expect(routines[0]).toEqual({
      key: [biceps, pullUps].sort((a, b) => a - b).join('-'),
      exerciseIds: [pullUps, biceps],
      exerciseNames: ['Pull ups', 'Dumbbell curl'],
      title: 'Brazos y espalda',
      lastWorkoutId: latest,
      lastDate: '2026-11-15',
      timesDone: 2,
    });
    expect(routines[1]).toMatchObject({ exerciseNames: ['Squats'], timesDone: 1 });
    expect(await listRoutines(db, 1)).toHaveLength(1);
  });
});
