import { describe, expect, it } from 'vitest';

import { exportBackup, parseBackup, restoreBackup } from './backup';
import {
  addDayNote,
  addSet,
  addWorkoutExercise,
  createExercise,
  createWorkout,
  findExerciseByName,
  listDayNotes,
  listExercises,
  listWorkoutDetails,
  setSetting,
} from './repo';
import { RENAMED_EXERCISES } from './schema';
import { createMigratedTestDb, createSchema2TestDb, SCHEMA_2_CATALOG_NAMES } from './testing';
import type { Db } from './database';

async function seed(db: Db, date: string) {
  const pullUps = (await findExerciseByName(db, 'Pull ups'))!;
  const workoutId = await createWorkout(db, {
    date,
    title: 'Casa',
    note: 'Buena sesión',
    startedAt: null,
    finishedAt: `${date}T12:00:00`,
    source: 'import',
  });
  const weId = await addWorkoutExercise(db, workoutId, pullUps.id, 'Mis dominadas');
  await addSet(db, weId, { reps: 10 }, { done: true });
  await addSet(db, weId, { reps: 9, bandReps: 1 }, { done: true });
  await addDayNote(db, date, 'Sore knee');
  await setSetting(db, 'theme', 'dark');
  await setSetting(db, 'rest_timer', '{"endsAt":1}');
}

async function snapshot(db: Db) {
  return {
    workouts: await listWorkoutDetails(db),
    exercises: await listExercises(db),
    notes: await listDayNotes(db),
  };
}

describe('respaldo', () => {
  it('exporta y restaura en otra base dejando todo idéntico', async () => {
    const source = await createMigratedTestDb();
    await seed(source, '2026-11-20');
    const backup = await exportBackup(source, new Date('2026-11-29T10:00:00Z'));
    expect(backup.exportedAt).toBe('2026-11-29T10:00:00.000Z');
    expect(backup.settings).toEqual([{ key: 'theme', value: 'dark' }]);

    const target = await createMigratedTestDb();
    const result = await restoreBackup(target, parseBackup(JSON.stringify(backup)));
    expect(result).toEqual({ workouts: 1, sets: 2, exercises: backup.exercises.length });
    expect(await snapshot(target)).toEqual(await snapshot(source));
  });

  it('reemplaza lo que ya había en la base', async () => {
    const source = await createMigratedTestDb();
    await seed(source, '2026-11-20');
    const backup = await exportBackup(source);

    const target = await createMigratedTestDb();
    await seed(target, '2026-01-05');
    await seed(target, '2026-01-06');
    await restoreBackup(target, backup);

    const workouts = await listWorkoutDetails(target);
    expect(workouts.map((w) => w.date)).toEqual(['2026-11-20']);
    expect(await listDayNotes(target)).toHaveLength(1);
  });

  it('rechaza archivos inválidos y no toca la base', async () => {
    const db = await createMigratedTestDb();
    await seed(db, '2026-11-20');
    const before = await snapshot(db);
    expect(() => parseBackup('no es json')).toThrow(/JSON/);
    expect(() => parseBackup('[]')).toThrow(/valid Fit Tracker backup/);
    expect(() => parseBackup(JSON.stringify({ app: 'otra' }))).toThrow(/valid Fit Tracker backup/);
    const valid = await exportBackup(db);
    expect(() => parseBackup(JSON.stringify({ ...valid, version: 2 }))).toThrow(/version/);
    expect(() => parseBackup(JSON.stringify({ ...valid, sets: 'x' }))).toThrow(/valid Fit Tracker backup/);
    expect(await snapshot(db)).toEqual(before);
  });

  it('si falla una inserción deshace todo', async () => {
    const db = await createMigratedTestDb();
    await seed(db, '2026-11-20');
    const before = await snapshot(db);
    const backup = await exportBackup(db);
    // Un ejercicio sin nombre viola NOT NULL a mitad de la restauración.
    backup.exercises[backup.exercises.length - 1] = { id: 9999, kind: 'strength' };
    await expect(restoreBackup(db, backup)).rejects.toThrow();
    expect(await snapshot(db)).toEqual(before);
  });

  it('respalda la dificultad, las medias repeticiones y el peso agregado', async () => {
    const source = await createMigratedTestDb();
    const pullUps = (await findExerciseByName(source, 'Pull ups'))!;
    const workoutId = await createWorkout(source, { date: '2026-11-20', finishedAt: '2026-11-20T12:00:00' });
    const rated = await addWorkoutExercise(source, workoutId, pullUps.id, null, 8.5);
    await addSet(source, rated, { weightKg: 10, reps: 10.5, bandReps: 0.5 });
    await addWorkoutExercise(source, workoutId, pullUps.id);

    const backup = await exportBackup(source);
    expect(backup.workoutExercises.map((row) => row.difficulty)).toEqual([8.5, null]);
    expect(backup.sets[0]).toMatchObject({ weight_kg: 10, reps: 10.5, band_reps: 0.5 });

    const target = await createMigratedTestDb();
    await restoreBackup(target, parseBackup(JSON.stringify(backup)));
    expect(await snapshot(target)).toEqual(await snapshot(source));
    const [workout] = await listWorkoutDetails(target);
    expect(workout.exercises.map((e) => e.difficulty)).toEqual([8.5, null]);
    expect(workout.exercises[0].sets[0]).toMatchObject({ weightKg: 10, reps: 10.5, bandReps: 0.5 });
  });

  it('restaura un respaldo de antes de la dificultad: queda en NULL', async () => {
    const source = await createMigratedTestDb();
    await seed(source, '2026-11-20');
    const backup = await exportBackup(source);
    // Así venían los respaldos con el esquema 1: workoutExercises sin la clave difficulty.
    const old = {
      ...backup,
      workoutExercises: backup.workoutExercises.map(({ difficulty, ...row }) => {
        expect(difficulty).toBeNull();
        return row;
      }),
    };
    expect(Object.keys(old.workoutExercises[0])).not.toContain('difficulty');

    const target = await createMigratedTestDb();
    await restoreBackup(target, parseBackup(JSON.stringify(old)));
    expect(await snapshot(target)).toEqual(await snapshot(source));
    const [workout] = await listWorkoutDetails(target);
    expect(workout.exercises[0]).toMatchObject({ label: 'Mis dominadas', difficulty: null });
    const stored = await target.getFirstAsync<{ kind: string }>(
      'SELECT typeof(difficulty) AS kind FROM workout_exercises',
    );
    expect(stored?.kind).toBe('null');
  });

  it('un respaldo con los nombres anteriores de los ejercicios queda con los nombres en inglés', async () => {
    const source = await createMigratedTestDb();
    const running = (await findExerciseByName(source, 'Running'))!;
    const workoutId = await createWorkout(source, { date: '2026-11-20', finishedAt: '2026-11-20T12:00:00' });
    const we = await addWorkoutExercise(source, workoutId, running.id, 'cerro');
    await addSet(source, we, { distanceKm: 5, durationS: 1500 });
    const backup = await exportBackup(source);
    // Así venían los respaldos exportados antes de la migración 3: el catálogo con los nombres que
    // sembraba el esquema 2.
    const oldNames = new Map(SCHEMA_2_CATALOG_NAMES.map(([then, now]) => [now, then]));
    const old = {
      ...backup,
      exercises: backup.exercises.map((row) => ({
        ...row,
        name: oldNames.get(row.name as string) ?? row.name,
      })),
    };
    expect(old.exercises.map((row) => row.name)).toEqual(
      expect.arrayContaining(['Trote', 'Biceps', 'Triceps overhead', 'Press de hombro']),
    );

    const target = await createMigratedTestDb();
    await restoreBackup(target, parseBackup(JSON.stringify(old)));
    expect(await snapshot(target)).toEqual(await snapshot(source));
    const [workout] = await listWorkoutDetails(target);
    expect(workout.exercises[0]).toMatchObject({ label: 'cerro', exercise: { name: 'Running' } });
    for (const [oldName] of RENAMED_EXERCISES) expect(await findExerciseByName(target, oldName)).toBeNull();
  });

  it('al restaurar, los nombres anteriores que van al mismo ejercicio se juntan en él', async () => {
    // Un respaldo exportado con el esquema 2, con ejercicios que había creado una importación.
    const source = await createSchema2TestDb();
    const extra = async (name: string) =>
      (await createExercise(source, { name, kind: 'strength', category: 'fuerza', usesWeight: true })).id;
    const ids: Record<string, number> = {
      'Shoulder press': await extra('Shoulder press'),
      'French press': await extra('French press'),
      Glute: await extra('Glute'),
    };
    for (const name of ['Press de hombro', 'Biceps', 'Triceps overhead']) {
      ids[name] = (await findExerciseByName(source, name))!.id;
    }
    const logged: [string, string][] = [
      ['2026-11-01', 'Press de hombro'],
      ['2026-11-02', 'Shoulder press'],
      ['2026-11-03', 'Triceps overhead'],
      ['2026-11-04', 'French press'],
      ['2026-11-05', 'Biceps'],
      ['2026-11-06', 'Glute'],
    ];
    for (const [index, [date, name]] of logged.entries()) {
      const workoutId = await createWorkout(source, { date, finishedAt: `${date}T12:00:00` });
      const we = await addWorkoutExercise(source, workoutId, ids[name]);
      await addSet(source, we, { weightKg: 10, reps: 10 + index });
    }
    const backup = await exportBackup(source);

    const target = await createMigratedTestDb();
    const result = await restoreBackup(target, parseBackup(JSON.stringify(backup)));
    expect(result).toEqual({ workouts: 6, sets: 6, exercises: 17 });

    // Press de hombro y Shoulder press quedan en uno; Triceps overhead y French press también.
    const exercises = await listExercises(target);
    expect(exercises).toHaveLength(15);
    for (const [oldName] of RENAMED_EXERCISES) expect(await findExerciseByName(target, oldName)).toBeNull();
    const id = async (name: string) => (await findExerciseByName(target, name))!.id;
    expect(await id('Dumbbell shoulder press')).toBe(ids['Press de hombro']);
    expect(await id('Overhead triceps extension')).toBe(ids['Triceps overhead']);
    expect(await id('Dumbbell curl')).toBe(ids.Biceps);
    expect(await id('Glute machine')).toBe(ids.Glute);

    const workouts = (await listWorkoutDetails(target)).reverse();
    expect(workouts.map((w) => [w.date, w.exercises[0].exercise.name, w.exercises[0].sets[0].reps])).toEqual([
      ['2026-11-01', 'Dumbbell shoulder press', 10],
      ['2026-11-02', 'Dumbbell shoulder press', 11],
      ['2026-11-03', 'Overhead triceps extension', 12],
      ['2026-11-04', 'Overhead triceps extension', 13],
      ['2026-11-05', 'Dumbbell curl', 14],
      ['2026-11-06', 'Glute machine', 15],
    ]);
  });

  it('ignora claves desconocidas del archivo', async () => {
    const db = await createMigratedTestDb();
    const backup = await exportBackup(db);
    backup.dayNotes = [{ id: 1, date: '2026-11-01', text: 'x', evil: "1); DROP TABLE sets; --" }];
    await restoreBackup(db, backup);
    expect(await listDayNotes(db)).toEqual([{ id: 1, date: '2026-11-01', text: 'x' }]);
  });
});
