import { describe, expect, it } from 'vitest';

import { CATALOG, findInCatalog } from '@/domain/catalog';

import type { Db } from './database';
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
import { migrate, RENAMED_EXERCISES, renameLegacyExercises, SCHEMA_VERSION } from './schema';
import { createMigratedTestDb, createSchema2TestDb, createTestDb } from './testing';

async function userVersion(db: Db): Promise<number> {
  return (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))!.user_version;
}

describe('esquema', () => {
  it('siembra el catálogo y se puede migrar dos veces sin duplicar', async () => {
    const db = await createMigratedTestDb();
    await migrate(db);
    expect(await userVersion(db)).toBe(SCHEMA_VERSION);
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

  it('lleva una base de la versión 1 a la 2 sin perder datos', async () => {
    const db = createTestDb();
    await migrate(db, 1);
    expect(await userVersion(db)).toBe(1);
    const columns = async () =>
      (await db.getAllAsync<{ name: string }>('PRAGMA table_info(workout_exercises)')).map((c) => c.name);
    expect(await columns()).not.toContain('difficulty');

    // Datos escritos como los dejaba la app con el esquema 1.
    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;
    const workoutId = await createWorkout(db, {
      date: '2026-11-20',
      title: 'Casa',
      finishedAt: '2026-11-20T12:00:00',
    });
    const we = await db.runAsync(
      'INSERT INTO workout_exercises (workout_id, exercise_id, position, label) VALUES (?, ?, 0, ?)',
      [workoutId, pullUps.id, 'banda verde'],
    );
    await addSet(db, we.lastInsertRowId, { reps: 10, bandReps: 1 });
    await addSet(db, we.lastInsertRowId, { weightKg: 10, reps: 8.5 });
    await addDayNote(db, '2026-11-21', 'Descanso');

    await migrate(db, 2);
    expect(await userVersion(db)).toBe(2);
    expect(await columns()).toContain('difficulty');

    const detail = (await getWorkoutDetail(db, workoutId))!;
    expect(detail).toMatchObject({ date: '2026-11-20', title: 'Casa' });
    expect(detail.exercises).toHaveLength(1);
    expect(detail.exercises[0]).toMatchObject({
      label: 'banda verde',
      difficulty: null,
      exercise: { name: 'Pull ups' },
    });
    expect(detail.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.bandReps])).toEqual([
      [null, 10, 1],
      [10, 8.5, null],
    ]);
    expect(await listDayNotes(db)).toHaveLength(1);
    expect(await listExercises(db)).toHaveLength(14);

    // Ya migrada, se puede anotar la dificultad.
    const rated = await addWorkoutExercise(db, workoutId, pullUps.id, null, 8.5);
    const after = (await getWorkoutDetail(db, workoutId))!;
    expect(after.exercises.map((e) => [e.id, e.difficulty])).toEqual([
      [we.lastInsertRowId, null],
      [rated, 8.5],
    ]);
  });

  it('lleva una base de la versión 2 a la 3: renombra los ejercicios o junta los repetidos', async () => {
    // Así sembraba el catálogo la app con el esquema 2: Biceps, Press de hombro, Trote, etc.
    const db = await createSchema2TestDb();
    expect(await userVersion(db)).toBe(2);

    // Ejercicios que crearon importaciones anteriores. De Bici y Barra abs ya existía también el
    // nombre nuevo (en otra capitalización), y French press va al mismo ejercicio que Triceps
    // overhead, así que se juntan.
    const created = async (name: string, kind: 'strength' | 'cardio' = 'strength') =>
      (await createExercise(db, { name, kind, category: kind === 'cardio' ? 'cardio' : 'fuerza', usesWeight: kind === 'strength' })).id;
    const lunges = await created('Estocadas');
    const deadlift = await created('peso muerto RUMANO');
    const indoorCycling = await created('indoor cycling', 'cardio');
    const barAbs = await created('Barra abs');
    const hangingLegRaises = await created('Hanging leg raises');
    const plank = await created('Plank');
    const frenchPress = await created('French press');
    const glute = await created('Glute');
    const id = async (name: string) => (await findExerciseByName(db, name))!.id;
    const trote = await id('Trote');
    const bici = await id('Bici');
    const sentadilla = await id('Sentadilla');
    const biceps = await id('Biceps');
    const tricepsOverhead = await id('Triceps overhead');
    const pressDeHombro = await id('Press de hombro');

    const sessions: [string, number, number][] = [
      ['2026-11-02', trote, 5],
      ['2026-11-03', bici, 20],
      ['2026-11-04', indoorCycling, 25],
      ['2026-11-05', sentadilla, 10],
      ['2026-11-06', lunges, 12],
      ['2026-11-07', deadlift, 8],
      ['2026-11-08', barAbs, 15],
      ['2026-11-09', hangingLegRaises, 9],
      ['2026-11-10', plank, 60],
      ['2026-11-12', biceps, 10],
      ['2026-11-13', tricepsOverhead, 11],
      ['2026-11-14', frenchPress, 12],
      ['2026-11-15', pressDeHombro, 8],
      ['2026-11-16', glute, 14],
    ];
    const workoutIds: number[] = [];
    for (const [date, exerciseId, value] of sessions) {
      const workoutId = await createWorkout(db, { date, title: 'Casa', note: 'nota', finishedAt: `${date}T12:00:00` });
      const we = await addWorkoutExercise(db, workoutId, exerciseId, 'etiqueta', 7);
      await addSet(db, we, { reps: value, weightKg: 10 });
      await addSet(db, we, { reps: value + 1 }, { done: false });
      workoutIds.push(workoutId);
    }
    await addDayNote(db, '2026-11-11', 'Sore knee');
    await setSetting(db, 'theme', 'dark');
    const counts = async () =>
      db.getFirstAsync<{ workouts: number; entries: number; sets: number }>(
        `SELECT (SELECT COUNT(*) FROM workouts) AS workouts, (SELECT COUNT(*) FROM workout_exercises) AS entries,
                (SELECT COUNT(*) FROM sets) AS sets`,
      );
    const before = await counts();
    expect(await listExercises(db)).toHaveLength(22);

    await migrate(db);
    expect(await userVersion(db)).toBe(3);

    const names = (await listExercises(db)).map((e) => e.name);
    expect(names).toHaveLength(19);
    for (const [oldName] of RENAMED_EXERCISES) expect(await findExerciseByName(db, oldName)).toBeNull();
    expect(names).toEqual(
      expect.arrayContaining([
        'Dumbbell row', 'Dumbbell shoulder press', 'Squats', 'Running', 'indoor cycling', 'Lunges',
        'Romanian deadlift', 'Hanging leg raises', 'Plank', 'Dumbbell curl', 'Overhead triceps extension',
        'Glute machine',
      ]),
    );
    // Renombrar conserva el id; juntar deja el del nombre nuevo.
    expect(await id('Running')).toBe(trote);
    expect(await id('Squats')).toBe(sentadilla);
    expect(await id('Lunges')).toBe(lunges);
    expect(await id('Romanian deadlift')).toBe(deadlift);
    expect(await id('Indoor cycling')).toBe(indoorCycling);
    expect(await id('Hanging leg raises')).toBe(hangingLegRaises);
    expect(await id('Dumbbell curl')).toBe(biceps);
    expect(await id('Overhead triceps extension')).toBe(tricepsOverhead);
    expect(await id('Dumbbell shoulder press')).toBe(pressDeHombro);
    expect(await id('Glute machine')).toBe(glute);
    // Los datos de las otras columnas no cambian.
    expect(await findExerciseByName(db, 'Running')).toMatchObject({ kind: 'cardio', category: 'cardio', restSeconds: 0 });
    expect(await findExerciseByName(db, 'Dumbbell curl')).toMatchObject({ kind: 'strength', usesWeight: true, restSeconds: 150 });

    expect(await counts()).toEqual(before);
    const exerciseOf = async (workoutId: number) => (await getWorkoutDetail(db, workoutId))!.exercises[0];
    const expected = [
      'Running', 'indoor cycling', 'indoor cycling', 'Squats', 'Lunges', 'Romanian deadlift', 'Hanging leg raises',
      'Hanging leg raises', 'Plank', 'Dumbbell curl', 'Overhead triceps extension', 'Overhead triceps extension',
      'Dumbbell shoulder press', 'Glute machine',
    ];
    for (const [index, workoutId] of workoutIds.entries()) {
      const entry = await exerciseOf(workoutId);
      const value = sessions[index][2];
      expect(entry).toMatchObject({ label: 'etiqueta', difficulty: 7, exercise: { name: expected[index] } });
      expect(entry.sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
        [10, value, true],
        [null, value + 1, false],
      ]);
    }
    expect(await getWorkoutDetail(db, workoutIds[0])).toMatchObject({ title: 'Casa', note: 'nota' });
    expect(await listDayNotes(db)).toMatchObject([{ date: '2026-11-11', text: 'Sore knee' }]);
    expect(await getSetting(db, 'theme')).toBe('dark');

    // Ya migrada, volver a abrirla no cambia nada.
    await migrate(db);
    expect((await listExercises(db)).map((e) => e.name)).toEqual(names);
  });

  it.each([
    ['solo Press de hombro', ['Press de hombro']],
    ['solo Shoulder press', ['Shoulder press']],
    ['Press de hombro y Shoulder press', ['Press de hombro', 'Shoulder press']],
    ['los dos anteriores y el definitivo', ['Shoulder press', 'Press de hombro', 'Dumbbell shoulder press']],
  ])('el press de hombro termina en Dumbbell shoulder press partiendo de %s', async (_, names) => {
    const final = 'Dumbbell shoulder press';
    const db = await createSchema2TestDb();
    // El primero es el del catálogo (sembrado como Press de hombro); los demás los creó a mano o una
    // importación. Cada uno con una sesión propia.
    const ids = new Map<string, number>();
    const catalogId = (await findExerciseByName(db, 'Press de hombro'))!.id;
    await db.runAsync('UPDATE exercises SET name = ? WHERE id = ?', [names[0], catalogId]);
    ids.set(names[0], catalogId);
    for (const name of names.slice(1)) {
      ids.set(name, (await createExercise(db, { name, kind: 'strength', category: 'fuerza', usesWeight: true })).id);
    }
    for (const [index, name] of names.entries()) {
      const date = `2026-11-0${index + 1}`;
      const workoutId = await createWorkout(db, { date, finishedAt: `${date}T12:00:00` });
      const we = await addWorkoutExercise(db, workoutId, ids.get(name)!);
      await addSet(db, we, { weightKg: 10, reps: 10 + index });
    }

    await migrate(db);

    const exercise = (await findExerciseByName(db, final))!;
    // Si el nombre definitivo ya existía se queda ese; si no, el primero de la lista que se renombra.
    expect(exercise.id).toBe(ids.get(final) ?? ids.get('Press de hombro') ?? ids.get('Shoulder press'));
    expect(await findExerciseByName(db, 'Press de hombro')).toBeNull();
    expect(await findExerciseByName(db, 'Shoulder press')).toBeNull();
    expect(await listExercises(db)).toHaveLength(14);
    // Todas las sesiones quedan en ese ejercicio, con sus series (la más reciente primero).
    const entries = (await listWorkoutDetails(db)).flatMap((w) => w.exercises);
    expect(entries.map((e) => [e.exercise.id, e.exercise.name])).toEqual(names.map(() => [exercise.id, final]));
    expect(entries.map((e) => e.sets.map((s) => s.reps))).toEqual(names.map((_, i) => [10 + i]).reverse());

    // Una segunda pasada no cambia nada: la primera ya dejó el nombre definitivo.
    const exercisesAfter = await listExercises(db);
    await renameLegacyExercises(db);
    expect(await listExercises(db)).toEqual(exercisesAfter);
  });

  it('cada nombre anterior va directo al definitivo, y los del catálogo siguen siendo alias', () => {
    // Si un nombre nuevo fuera también uno anterior, una pasada podría quedar a medio camino.
    const oldNames = new Set(RENAMED_EXERCISES.map(([oldName]) => oldName.toLowerCase()));
    expect(oldNames.size).toBe(RENAMED_EXERCISES.length);
    expect(RENAMED_EXERCISES.filter(([, newName]) => oldNames.has(newName.toLowerCase()))).toEqual([]);
    // Un archivo de importación o unas notas con el nombre anterior llegan al mismo ejercicio.
    for (const [oldName, newName] of RENAMED_EXERCISES) {
      if (CATALOG.some((entry) => entry.name === newName)) expect(findInCatalog(oldName)?.name).toBe(newName);
    }
  });

  it('una base nueva siembra el catálogo directamente en inglés', async () => {
    const db = await createMigratedTestDb();
    const names = (await listExercises(db)).map((e) => e.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Dumbbell row', 'Dumbbell shoulder press', 'Squats', 'Running', 'Indoor cycling', 'Dumbbell curl',
        'Overhead triceps extension',
      ]),
    );
    for (const [oldName] of RENAMED_EXERCISES) expect(names).not.toContain(oldName);
  });
});

describe('medias repeticiones', () => {
  it('10.5 sobrevive al guardarse en una columna INTEGER (SQLite la deja como REAL)', async () => {
    const db = await createMigratedTestDb();
    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;
    const workoutId = await createWorkout(db, { date: '2026-11-27', finishedAt: '2026-11-27' });
    const we = await addWorkoutExercise(db, workoutId, pullUps.id);
    const half = await addSet(db, we, { reps: 10.5, bandReps: 1.5 });
    const whole = await addSet(db, we, { reps: 10 });

    const stored = await db.getAllAsync<{ id: number; reps: number; repsType: string; bandType: string | null }>(
      'SELECT id, reps, typeof(reps) AS repsType, typeof(band_reps) AS bandType FROM sets ORDER BY id',
    );
    expect(stored).toEqual([
      { id: half, reps: 10.5, repsType: 'real', bandType: 'real' },
      { id: whole, reps: 10, repsType: 'integer', bandType: 'null' },
    ]);

    const detail = (await getWorkoutDetail(db, workoutId))!;
    expect(detail.exercises[0].sets.map((s) => [s.reps, s.bandReps])).toEqual([
      [10.5, 1.5],
      [10, null],
    ]);

    await updateSet(db, whole, { reps: 7.5 });
    const sum = await db.getFirstAsync<{ total: number }>('SELECT SUM(reps) AS total FROM sets');
    expect(sum?.total).toBe(18);
    expect((await getWorkoutDetail(db, workoutId))!.exercises[0].sets[1].reps).toBe(7.5);
  });
});

describe('repo', () => {
  it('guarda y lee una sesión con ejercicios y series en orden', async () => {
    const db = await createMigratedTestDb();
    const biceps = (await findExerciseByName(db, 'Dumbbell curl'))!;
    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;

    const workoutId = await createWorkout(db, { date: '2026-11-27', finishedAt: '2026-11-27' });
    const first = await addWorkoutExercise(db, workoutId, biceps.id);
    const second = await addWorkoutExercise(db, workoutId, pullUps.id, 'con banda verde');
    await addSet(db, first, { weightKg: 10, reps: 10 });
    await addSet(db, first, { weightKg: 11.5, reps: 8 });
    const planned = await addSet(db, second, { reps: 9, bandReps: 1 }, { done: false });

    const detail = (await getWorkoutDetail(db, workoutId))!;
    expect(detail.date).toBe('2026-11-27');
    expect(detail.exercises.map((e) => e.exercise.name)).toEqual(['Dumbbell curl', 'Pull ups']);
    expect(detail.exercises[0].sets.map((s) => [s.position, s.weightKg, s.reps, s.done])).toEqual([
      [0, 10, 10, true],
      [1, 11.5, 8, true],
    ]);
    expect(detail.exercises[1].label).toBe('con banda verde');
    expect(detail.exercises.map((e) => e.difficulty)).toEqual([null, null]);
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
    const running = (await findExerciseByName(db, 'Running'))!;
    const october = await createWorkout(db, { date: '2026-10-14', finishedAt: '2026-10-14' });
    const november = await createWorkout(db, { date: '2026-11-04', finishedAt: '2026-11-04' });
    const inProgress = await createWorkout(db, { date: '2026-11-29', startedAt: 'x' });
    for (const id of [october, november, inProgress]) {
      const we = await addWorkoutExercise(db, id, running.id);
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
    const biceps = (await findExerciseByName(db, 'Dumbbell curl'))!;
    expect(biceps.restSeconds).toBe(150);

    // Tres toques seguidos, sin releer entre medio: cada uno suma sobre el valor guardado.
    await Promise.all([
      adjustExerciseRest(db, biceps.id, 30),
      adjustExerciseRest(db, biceps.id, 30),
      adjustExerciseRest(db, biceps.id, 30),
    ]);
    expect((await findExerciseByName(db, 'Dumbbell curl'))!.restSeconds).toBe(240);

    await adjustExerciseRest(db, biceps.id, 9999);
    expect((await findExerciseByName(db, 'Dumbbell curl'))!.restSeconds).toBe(600);
    await adjustExerciseRest(db, biceps.id, -9999);
    expect((await findExerciseByName(db, 'Dumbbell curl'))!.restSeconds).toBe(0);
  });
});
