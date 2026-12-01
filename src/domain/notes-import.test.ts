import { describe, expect, it } from 'vitest';

import type { Db } from '@/db/database';
import {
  createExercise,
  findExerciseByName,
  getWorkoutDetail,
  listDayNotes,
  listExercises,
  listWorkoutDetails,
} from '@/db/repo';
import { createMigratedTestDb, REAL_NOTES } from '@/db/testing';

import { summarizeSets } from './format';
import { parseImportFile } from './import-file';
import { applyImport, planImport } from './notes-import';
import { parseNotes } from './notes-parser';

const fixture = REAL_NOTES ?? '';
const parsed = parseNotes(fixture, '2026-11-29');

async function importFixture(): Promise<Db> {
  const db = await createMigratedTestDb();
  const plan = await planImport(db, parsed);
  await applyImport(db, plan);
  return db;
}

async function sums(db: Db, from: string, to: string) {
  const range = [from, to];
  const dates = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(DISTINCT date) AS n FROM workouts WHERE date BETWEEN ? AND ?',
    range,
  );
  const volume = await db.getFirstAsync<{ v: number | null }>(
    `SELECT SUM(s.weight_kg * s.reps) AS v FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE s.done = 1 AND w.date BETWEEN ? AND ?`,
    range,
  );
  const perExercise = async (name: string, column: string) => {
    const row = await db.getFirstAsync<{ v: number | null }>(
      `SELECT SUM(s.${column}) AS v FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       JOIN workouts w ON w.id = we.workout_id
       JOIN exercises e ON e.id = we.exercise_id
       WHERE s.done = 1 AND e.name = ? AND w.date BETWEEN ? AND ?`,
      [name, ...range],
    );
    return row?.v ?? 0;
  };
  return { dates: dates?.n ?? 0, volume: volume?.v ?? 0, perExercise };
}

describe.skipIf(REAL_NOTES === null)('importar las notas reales', () => {
  it('crea 55 sesiones, 1 nota y solo las cinco máquinas nuevas', async () => {
    const db = await createMigratedTestDb();
    const plan = await planImport(db, parsed);
    expect(plan.days.filter((d) => d.status === 'new')).toHaveLength(55);
    expect(plan.newExercises).toHaveLength(5);

    const summary = await applyImport(db, plan);
    expect(summary.workouts).toBe(55);
    expect(summary.notes).toBe(1);
    expect([...summary.exercisesCreated].sort()).toEqual(
      [
        'Glute',
        'Contracción pierna sentado',
        'Sentadilla press sentado',
        'Aducción caderas',
        'Extensión pierna',
      ].sort(),
    );
    expect([...plan.newExercises].sort()).toEqual([...summary.exercisesCreated].sort());

    const names = (await listExercises(db)).map((e) => e.name);
    expect(names).toHaveLength(19);
    // Los alias y los nombres anteriores del catálogo quedan en el ejercicio con el nombre en inglés.
    for (const alias of ['Hombro', 'Espalda', 'Biceps', 'Triceps', 'Triceps overhead', 'Sentadilla', 'Trote', 'Bici', 'Pulls ups', 'Dead hangs', 'City 10K 2026']) {
      expect(names).not.toContain(alias);
    }
    expect(names).toEqual(
      expect.arrayContaining([
        'Dumbbell shoulder press', 'Dumbbell row', 'Squats', 'Running', 'Dumbbell curl', 'Overhead triceps extension',
      ]),
    );
    expect(await listDayNotes(db)).toMatchObject([{ date: '2026-08-10', text: expect.any(String) }]);
  });

  it('infiere el tipo de las máquinas nuevas', async () => {
    const db = await importFixture();
    const glute = (await listExercises(db)).find((e) => e.name === 'Glute');
    expect(glute).toMatchObject({ kind: 'strength', category: 'fuerza', usesWeight: true, restSeconds: 150 });
  });

  it('guarda una carrera con nombre propio como Running con etiqueta, y la sesión solo con título', async () => {
    const db = await importFixture();
    const all = await listWorkoutDetails(db);
    expect(all.every((w) => w.source === 'import' && w.finishedAt !== null)).toBe(true);

    const namedRun = all.find((w) => w.date === '2026-11-15');
    expect(namedRun?.exercises).toHaveLength(1);
    expect(namedRun?.exercises[0]).toMatchObject({ label: expect.any(String), exercise: { name: 'Running' } });
    expect(namedRun?.exercises[0].sets).toMatchObject([{ distanceKm: 5, done: true }]);

    const titled = all.find((w) => w.date === '2026-08-30');
    expect(titled).toMatchObject({ title: expect.any(String), exercises: [] });
    expect(await getWorkoutDetail(db, titled!.id)).not.toBeNull();
  });

  it('mapea los alias al ejercicio del catálogo', async () => {
    const db = await importFixture();
    const all = await listWorkoutDetails(db);
    const nov8 = all.find((w) => w.date === '2026-11-08');
    expect(nov8?.exercises[0].exercise.name).toBe('Squats');
    expect(nov8?.exercises[0].label).toBeNull();
  });

  it('importar de nuevo no agrega nada', async () => {
    const db = await importFixture();
    const plan = await planImport(db, parsed);
    expect(plan.days).toHaveLength(55);
    expect(plan.days.every((d) => d.status === 'duplicate')).toBe(true);
    expect(plan.notes.map((n) => n.status)).toEqual(['duplicate']);
    expect(plan.newExercises).toEqual([]);

    const summary = await applyImport(db, plan);
    expect(summary).toEqual({ workouts: 0, sets: 0, notes: 0, exercisesCreated: [] });
    expect(await listWorkoutDetails(db)).toHaveLength(55);
    expect(await listDayNotes(db)).toHaveLength(1);
  });

  it('noviembre: totales calculados a mano', async () => {
    const db = await importFixture();
    const s = await sums(db, '2026-11-01', '2026-11-29');
    expect(s.dates).toBe(15);
    expect(s.volume).toBeCloseTo(6115.5);
    expect(await s.perExercise('Pull ups', 'reps')).toBe(77);
    expect(await s.perExercise('Pull ups', 'band_reps')).toBe(5);
    expect(await s.perExercise('Running', 'distance_km')).toBeCloseTo(21.4);
  });

  it('octubre: totales calculados a mano', async () => {
    const db = await importFixture();
    const s = await sums(db, '2026-10-01', '2026-10-29');
    expect(s.dates).toBe(16);
    expect(s.volume).toBeCloseTo(4882);
    expect(await s.perExercise('Pull ups', 'reps')).toBe(138);
    expect(await s.perExercise('Running', 'distance_km')).toBeCloseTo(18);
  });
});

describe('importar: casos sueltos', () => {
  it('crea ejercicios nuevos con el tipo inferido y sin duplicarlos', async () => {
    const db = await createMigratedTestDb();
    const text = [
      '3 noviembre',
      'Dips. 10 - 8',
      'Plancha 30s',
      'Remo ergómetro 25min',
      '',
      '2 noviembre',
      'dips. 9 - 7',
    ].join('\n');
    const plan = await planImport(db, parseNotes(text, '2026-11-29'));
    expect(plan.newExercises).toEqual(['Dips', 'Plancha', 'Remo ergómetro']);
    await applyImport(db, plan);
    const byName = new Map((await listExercises(db)).map((e) => [e.name, e]));
    expect(byName.get('Dips')).toMatchObject({ kind: 'strength', category: 'calistenia', usesWeight: false });
    expect(byName.get('Plancha')).toMatchObject({ kind: 'timed', category: 'calistenia', restSeconds: 120 });
    expect(byName.get('Remo ergómetro')).toMatchObject({ kind: 'cardio', category: 'cardio', restSeconds: 0 });
    expect(byName.size).toBe(17);
  });

  it('no escribe nada si falla en medio de la transacción', async () => {
    const db = await createMigratedTestDb();
    const plan = await planImport(db, parseNotes('3 noviembre\nTrote 4km\n\n2 noviembre\nBici 30min', '2026-11-29'));
    // Falla al guardar la segunda serie, con la primera sesión ya escrita.
    let inserts = 0;
    const failing: Db = {
      ...db,
      runAsync: async (sql, params) => {
        if (sql.includes('INSERT INTO sets') && ++inserts === 2) throw new Error('falla simulada');
        return db.runAsync(sql, params);
      },
    };
    await expect(applyImport(failing, plan)).rejects.toThrow('falla simulada');
    expect(await listWorkoutDetails(db)).toHaveLength(0);
  });
});

describe('importar dificultad, medias repeticiones y peso agregado', () => {
  const json = JSON.stringify({
    app: 'fit-tracker',
    type: 'import',
    version: 1,
    workouts: [
      {
        date: '2021-01-02',
        exercises: [
          { name: 'Pull ups', difficulty: 9, sets: [{ weightKg: 10, reps: 11.5 }, { weightKg: 10, reps: 8 }, { weightKg: 10, reps: 8 }] },
          { name: 'Push ups', difficulty: 8.5, sets: [{ reps: 14.5 }, { reps: 14 }] },
          { name: 'Biceps', sets: [{ weightKg: 10, reps: 10 }] },
          { name: 'Plancha lastre', sets: [{ weightKg: 10, durationS: 60 }] },
          { name: 'Pull ups', label: 'banda negra', sets: [{ reps: 9, bandReps: 1.5 }] },
        ],
      },
    ],
  });

  it('el plan sabe en qué ejercicio queda cada entrada, para la vista previa', async () => {
    const db = await createMigratedTestDb();
    const plan = await planImport(db, parseImportFile(json));
    const [day] = plan.days;
    expect(day.exercises).toEqual([
      { kind: 'strength', usesWeight: false },
      { kind: 'strength', usesWeight: false },
      { kind: 'strength', usesWeight: true },
      // Peso con tiempo y sin reps: una plancha con peso agregado, no un ejercicio con mancuernas.
      { kind: 'timed', usesWeight: false },
      { kind: 'strength', usesWeight: false },
    ]);
    expect(day.day.entries.map((entry, i) => summarizeSets(entry.sets, day.exercises[i]))).toEqual([
      '3 sets · 11.5, 8, 8 reps · +10 kg',
      '2 sets · 14.5, 14 reps',
      '1 set · 10 reps · 10 kg',
      '1 set · 60 s · +10 kg',
      '1 set · 9 (+1.5) reps',
    ]);
    expect(plan.newExercises).toEqual(['Plancha lastre']);
  });

  it('el tipo de la vista previa sale de la base cuando el ejercicio ya existe', async () => {
    const db = await createMigratedTestDb();
    const pullUps = (await findExerciseByName(db, 'Pull ups'))!;
    await db.runAsync('UPDATE exercises SET uses_weight = 1 WHERE id = ?', [pullUps.id]);
    await createExercise(db, { name: 'Plancha lastre', kind: 'timed', category: 'calistenia' });
    const [day] = (await planImport(db, parseImportFile(json))).days;
    expect(day.exercises[0]).toEqual({ kind: 'strength', usesWeight: true });
    expect(day.exercises[3]).toEqual({ kind: 'timed', usesWeight: false });
  });

  it('guarda la dificultad, las medias reps y el peso agregado tal como vienen', async () => {
    const db = await createMigratedTestDb();
    const summary = await applyImport(db, await planImport(db, parseImportFile(json)));
    expect(summary).toMatchObject({ workouts: 1, sets: 8, exercisesCreated: ['Plancha lastre'] });

    const [workout] = await listWorkoutDetails(db);
    expect(workout.exercises.map((e) => [e.exercise.name, e.label, e.difficulty])).toEqual([
      ['Pull ups', null, 9],
      ['Push ups', null, 8.5],
      ['Dumbbell curl', null, null],
      ['Plancha lastre', null, null],
      ['Pull ups', 'banda negra', null],
    ]);
    const [pull, push, , plank, band] = workout.exercises;
    expect(pull.exercise.usesWeight).toBe(false);
    expect(pull.sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [10, 11.5],
      [10, 8],
      [10, 8],
    ]);
    expect(push.sets.map((s) => s.reps)).toEqual([14.5, 14]);
    expect(plank.exercise).toMatchObject({ kind: 'timed', usesWeight: false });
    expect(plank.sets[0]).toMatchObject({ weightKg: 10, durationS: 60, reps: null });
    expect(band.sets[0]).toMatchObject({ reps: 9, bandReps: 1.5 });
  });
});
