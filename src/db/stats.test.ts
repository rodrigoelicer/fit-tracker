import { describe, expect, it } from 'vitest';

import type { Db } from './database';
import { addSet, addWorkoutExercise, createExercise, createWorkout, findExerciseByName } from './repo';
import { startWorkout } from './session';
import {
  comparisonRanges,
  getExerciseSeries,
  getExerciseSessionSets,
  getLastSessionValues,
  getMonthComparison,
  listExerciseSummaries,
} from './stats';
import { createMigratedTestDb } from './testing';

async function log(
  db: Db,
  date: string,
  entries: Record<string, object[]>,
  options: { finished?: boolean; label?: string } = {},
): Promise<number> {
  const id = await createWorkout(db, {
    date,
    finishedAt: options.finished === false ? null : `${date}T12:00:00Z`,
  });
  for (const [name, sets] of Object.entries(entries)) {
    const exercise = (await findExerciseByName(db, name))!;
    const we = await addWorkoutExercise(db, id, exercise.id, options.label ?? null);
    for (const values of sets) await addSet(db, we, values);
  }
  return id;
}

describe('comparisonRanges', () => {
  it('a mitad de mes compara hasta el mismo día', () => {
    expect(comparisonRanges('2026-11-10', '2026-11-29')).toEqual({
      current: { from: '2026-11-01', to: '2026-11-29' },
      previous: { from: '2026-10-01', to: '2026-10-29' },
      partial: true,
    });
  });

  it('recorta el día al largo del mes anterior', () => {
    const r = comparisonRanges('2026-03-31', '2026-03-31');
    expect(r.previous).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(r.partial).toBe(true);
  });

  it('un mes pasado se compara completo', () => {
    expect(comparisonRanges('2026-10-15', '2026-11-29')).toEqual({
      current: { from: '2026-10-01', to: '2026-10-31' },
      previous: { from: '2026-09-01', to: '2026-09-30' },
      partial: false,
    });
    expect(comparisonRanges('2026-01-05', '2026-11-29').previous).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    });
  });
});

describe('getMonthComparison', () => {
  it('solo muestra días cuando no hay datos', async () => {
    const db = await createMigratedTestDb();
    const result = await getMonthComparison(db, '2026-11-01', '2026-11-29');
    expect(result.month).toBe('2026-11');
    expect(result.lines).toEqual([
      { key: 'days', label: 'Days trained', unit: 'días', current: 0, previous: 0 },
    ]);
  });

  it('cuenta días y volumen, e ignora series planificadas y fechas fuera de rango', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-03', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }, { weightKg: 10.7, reps: 10 }] });
    await log(db, '2026-11-03', { 'Hammer curls': [{ weightKg: 5, reps: 10 }] }); // mismo día
    await log(db, '2026-11-20', { 'Dumbbell curl': [{ weightKg: 12, reps: 5 }] });
    await log(db, '2026-10-05', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }] });
    await log(db, '2026-10-30', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }] }); // fuera del rango parcial
    // Sesión terminada solo con series planificadas: cuenta como día (terminada) pero sin volumen.
    const planned = await createWorkout(db, { date: '2026-11-25', finishedAt: 'x' });
    const we = await addWorkoutExercise(db, planned, (await findExerciseByName(db, 'Dumbbell curl'))!.id);
    await addSet(db, we, { weightKg: 100, reps: 100 }, { done: false });

    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    expect(result.lines[0]).toMatchObject({ key: 'days', current: 3, previous: 1 });
    expect(result.lines[1]).toEqual({
      key: 'volume', label: 'Volume lifted', unit: 'kg',
      current: 100 + 107 + 50 + 60, previous: 100,
    });
    expect(result.lines).toHaveLength(2);
  });

  it('una sesión en curso con una serie hecha cuenta como día; sin series hechas no', async () => {
    const db = await createMigratedTestDb();
    const biceps = (await findExerciseByName(db, 'Dumbbell curl'))!;
    const id = await startWorkout(db, { exerciseIds: [biceps.id], date: '2026-11-28', now: new Date(2026, 10, 28) });
    expect((await getMonthComparison(db, '2026-11-29', '2026-11-29')).lines[0].current).toBe(0);
    await db.runAsync('UPDATE sets SET done = 1, weight_kg = 10, reps = 10');
    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    expect(id).toBeGreaterThan(0);
    expect(result.lines[0].current).toBe(1);
    expect(result.lines[1]).toMatchObject({ key: 'volume', current: 100 });
  });

  it('redondea el volumen para ocultar ruido de coma flotante', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-02', { 'Dumbbell curl': [{ weightKg: 0.1, reps: 3 }, { weightKg: 0.7, reps: 3 }, { weightKg: 21.4, reps: 1 }] });
    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    expect(result.lines[1].current).toBe(23.8);
  });

  it('limita las repeticiones sin peso a los 2 ejercicios con más sesiones', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-02', { 'Pull ups': [{ reps: 6, bandReps: 3 }], 'Push ups': [{ reps: 20 }], 'Chin ups': [{ reps: 3 }] });
    await log(db, '2026-11-04', { 'Pull ups': [{ reps: 7 }], 'Push ups': [{ reps: 25 }], 'Chin ups': [{ reps: 4 }] });
    await log(db, '2026-10-04', { 'Pull ups': [{ reps: 5 }], 'Chin ups': [{ reps: 2 }] });
    await log(db, '2026-10-06', { 'Dead hang': [{ durationS: 60 }] }); // timed: no cuenta

    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    const reps = result.lines.filter((l) => l.unit === 'reps');
    // Pull ups: 3 sesiones, Chin ups: 3 (empate, gana por nombre: Chin ups < Pull ups), Push ups: 2.
    // Las dos usan banda: la línea lleva solo el nombre y suma las repeticiones sin ayuda.
    expect(reps.map((l) => l.label)).toEqual(['Chin ups', 'Pull ups']);
    expect(reps[1]).toMatchObject({ current: 13, previous: 5 });
    expect(reps[0]).toMatchObject({ key: expect.stringMatching(/^reps:\d+$/), current: 7, previous: 2 });
  });

  it('el peso agregado en pull ups no entra al volumen; sus reps, medias incluidas, sí cuentan', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-02', {
      'Dumbbell curl': [{ weightKg: 10, reps: 10 }],
      'Pull ups': [{ weightKg: 10, reps: 8 }, { weightKg: 10, reps: 6.5 }, { reps: 10.5, bandReps: 1 }],
      'Dead hang': [{ weightKg: 5, durationS: 30 }],
    });
    await log(db, '2026-10-02', { 'Pull ups': [{ weightKg: 20, reps: 5 }] });

    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    // Solo Dumbbell curl (usa peso): 10 × 10. Las pull ups con +10 kg habrían sumado 145 más.
    expect(result.lines.find((l) => l.key === 'volume')).toMatchObject({ current: 100, previous: 0 });
    const pullUps = result.lines.find((l) => l.label === 'Pull ups');
    expect(pullUps).toMatchObject({ unit: 'reps', current: 25, previous: 5 });
  });

  it('sin ejercicios con peso, el peso agregado no hace aparecer la línea de volumen', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-02', { 'Pull ups': [{ weightKg: 10, reps: 8 }] });
    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    expect(result.lines.map((l) => l.key)).not.toContain('volume');
  });

  it('suma distancia y cae a minutos cuando no hay distancia, ordenado por nombre', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-02', { Running: [{ distanceKm: 5.1, durationS: 1700 }, { distanceKm: 0.3 }], 'Indoor cycling': [{ durationS: 2430 }] });
    await log(db, '2026-10-02', { Running: [{ distanceKm: 4 }], 'Indoor cycling': [{ durationS: 600 }] });
    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    const cardio = result.lines.filter((l) => l.unit === 'km' || l.unit === 'min');
    expect(cardio.map((l) => [l.label, l.unit, l.current, l.previous])).toEqual([
      ['Indoor cycling', 'min', 41, 10],
      ['Running', 'km', 5.4, 4],
    ]);
    expect(cardio[0].key).toMatch(/^min:\d+$/);
    expect(cardio[1].key).toMatch(/^km:\d+$/);
  });

  it('ordena las líneas: días, cardio, volumen y las reps del peso del cuerpo', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-02', {
      'Pull ups': [{ reps: 8 }],
      'Dumbbell curl': [{ weightKg: 10, reps: 10 }],
      Running: [{ distanceKm: 5 }],
    });
    const result = await getMonthComparison(db, '2026-11-29', '2026-11-29');
    expect(result.lines.map((l) => l.label)).toEqual(['Days trained', 'Running', 'Volume lifted', 'Pull ups']);
  });

  it('un mes pasado usa meses completos', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-10-31', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }] });
    await log(db, '2026-09-30', { 'Dumbbell curl': [{ weightKg: 10, reps: 5 }] });
    const result = await getMonthComparison(db, '2026-10-12', '2026-11-29');
    expect(result.partial).toBe(false);
    expect(result.lines[0]).toMatchObject({ current: 1, previous: 1 });
    expect(result.lines[1]).toMatchObject({ current: 100, previous: 50 });
  });
});

describe('getExerciseSeries', () => {
  it('da un punto por sesión con series hechas, de la más antigua a la más nueva', async () => {
    const db = await createMigratedTestDb();
    const biceps = (await findExerciseByName(db, 'Dumbbell curl'))!;
    await log(db, '2026-11-10', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }, { weightKg: 12, reps: 8 }] });
    const w1 = await log(db, '2026-11-01', { 'Dumbbell curl': [{ weightKg: 8, reps: 12 }] }, { label: 'ligero' });
    const planned = await createWorkout(db, { date: '2026-11-15' });
    const we = await addWorkoutExercise(db, planned, biceps.id);
    await addSet(db, we, { weightKg: 50, reps: 1 }, { done: false });
    await log(db, '2026-11-12', { 'Hammer curls': [{ weightKg: 5, reps: 5 }] });

    const series = await getExerciseSeries(db, biceps.id);
    expect(series.map((p) => p.date)).toEqual(['2026-11-01', '2026-11-10']);
    expect(series[0]).toMatchObject({ workoutId: w1, label: 'ligero', sets: 1, topWeightKg: 8, volumeKg: 96 });
    expect(series[1]).toMatchObject({
      label: null, sets: 2, topWeightKg: 12, volumeKg: 196, reps: 18, bestReps: 10,
      bandReps: 0, paceSPerKm: null, bestDurationS: null,
    });
  });

  it('calcula banda, duración, distancia y ritmo', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-01', { 'Pull ups': [{ reps: 6, bandReps: 3 }, { reps: 5, bandReps: 3 }, { bandReps: 9 }] });
    await log(db, '2026-11-02', { 'Dead hang': [{ durationS: 30 }, { durationS: 60 }] });
    await log(db, '2026-11-03', { Running: [{ distanceKm: 5, durationS: 1710 }] });
    const pull = (await getExerciseSeries(db, (await findExerciseByName(db, 'Pull ups'))!.id))[0];
    expect(pull).toMatchObject({ reps: 11, bandReps: 15, bestReps: 6, topWeightKg: null, volumeKg: 0 });
    const hang = (await getExerciseSeries(db, (await findExerciseByName(db, 'Dead hang'))!.id))[0];
    expect(hang).toMatchObject({ bestDurationS: 60, totalDurationS: 90, bestReps: null });
    const run = (await getExerciseSeries(db, (await findExerciseByName(db, 'Running'))!.id))[0];
    expect(run).toMatchObject({ distanceKm: 5, totalDurationS: 1710, paceSPerKm: 342 });
  });

  it('pull ups con peso agregado y medias reps', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-01', { 'Pull ups': [{ weightKg: 10, reps: 11.5 }, { weightKg: 10, reps: 8 }, { reps: 10, bandReps: 0.5 }] });
    const [point] = await getExerciseSeries(db, (await findExerciseByName(db, 'Pull ups'))!.id);
    expect(point).toMatchObject({ sets: 3, reps: 29.5, bandReps: 0.5, bestReps: 11.5, topWeightKg: 10 });
  });
});

describe('listExerciseSummaries', () => {
  it('ordena primero los que tienen historial y luego el resto por nombre', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-01', { Squats: [{ weightKg: 20, reps: 10 }] });
    await log(db, '2026-11-20', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }] });
    await log(db, '2026-11-25', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }] });
    const planned = await createWorkout(db, { date: '2026-11-28' });
    const we = await addWorkoutExercise(db, planned, (await findExerciseByName(db, 'Indoor cycling'))!.id);
    await addSet(db, we, { distanceKm: 3 }, { done: false });

    const summaries = await listExerciseSummaries(db);
    expect(summaries).toHaveLength(14);
    expect(summaries.slice(0, 2).map((s) => [s.exercise.name, s.sessions, s.lastDate])).toEqual([
      ['Dumbbell curl', 2, '2026-11-25'],
      ['Squats', 1, '2026-11-01'],
    ]);
    const rest = summaries.slice(2).map((s) => s.exercise.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })));
    expect(summaries[2]).toMatchObject({ sessions: 0, lastDate: null });
    expect(rest).toContain('Indoor cycling');
  });

  it("con 'name' ordena todos por nombre sin distinguir mayúsculas, sin importar la fecha", async () => {
    const db = await createMigratedTestDb();
    // Nombres en minúscula, como los que puede crear una importación: un orden que distinguiera
    // mayúsculas los dejaría al final.
    await createExercise(db, { name: 'abdominales', kind: 'strength', category: 'calistenia' });
    await createExercise(db, { name: 'dips', kind: 'strength', category: 'calistenia' });
    await log(db, '2026-11-01', { Squats: [{ weightKg: 20, reps: 10 }] });
    await log(db, '2026-11-20', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }] });
    await log(db, '2026-11-25', { 'Dumbbell curl': [{ weightKg: 10, reps: 10 }], dips: [{ reps: 8 }] });

    const summaries = await listExerciseSummaries(db, 'name');
    expect(summaries.map((s) => s.exercise.name)).toEqual([
      'abdominales', 'Chin ups', 'Dead hang', 'dips', 'Dumbbell curl', 'Dumbbell row',
      'Dumbbell shoulder press', 'Hammer curls', 'Indoor cycling', 'Lateral raises',
      'Overhead triceps extension', 'Pull ups', 'Push ups', 'Reverse wrist curl', 'Running', 'Squats',
    ]);
    // Cada uno conserva sus sesiones y su última fecha.
    const byName = new Map(summaries.map((s) => [s.exercise.name, [s.sessions, s.lastDate]]));
    expect(byName.get('Dumbbell curl')).toEqual([2, '2026-11-25']);
    expect(byName.get('dips')).toEqual([1, '2026-11-25']);
    expect(byName.get('Squats')).toEqual([1, '2026-11-01']);
    expect(byName.get('abdominales')).toEqual([0, null]);

    // El orden por omisión, el del selector de ejercicios, sigue siendo por fecha.
    expect((await listExerciseSummaries(db)).slice(0, 3).map((s) => s.exercise.name)).toEqual([
      'dips', 'Dumbbell curl', 'Squats',
    ]);
  });
});

describe('getExerciseSessionSets', () => {
  it('agrupa las series hechas por sesión y deja fuera las no hechas', async () => {
    const db = await createMigratedTestDb();
    const curl = (await findExerciseByName(db, 'Dumbbell curl'))!;
    const w1 = await log(db, '2026-11-01', { 'Dumbbell curl': [{ weightKg: 8, reps: 12 }] });
    const w2 = await log(db, '2026-11-10', {
      'Dumbbell curl': [{ weightKg: 10, reps: 10 }, { weightKg: 12, reps: 8 }],
    });
    const we = await addWorkoutExercise(db, w2, curl.id);
    await addSet(db, we, { weightKg: 50, reps: 1 }, { done: false });
    await log(db, '2026-11-12', { Squats: [{ weightKg: 5, reps: 5 }] });

    const sessions = await getExerciseSessionSets(db, curl.id);
    expect([...sessions.keys()]).toEqual([w1, w2]);
    expect(sessions.get(w1)).toEqual([{ weightKg: 8, reps: 12, bandReps: null, durationS: null, distanceKm: null }]);
    expect(sessions.get(w2)!.map((s) => [s.weightKg, s.reps])).toEqual([[10, 10], [12, 8]]);
  });
});

describe('getLastSessionValues', () => {
  it('da lo mejor de la última sesión de cada ejercicio con historial, en una consulta', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-01', { 'Dumbbell curl': [{ weightKg: 20, reps: 5 }], 'Pull ups': [{ reps: 12 }] });
    await log(db, '2026-11-10', {
      'Dumbbell curl': [{ weightKg: 10, reps: 10 }, { weightKg: 12, reps: 8 }],
      'Pull ups': [{ reps: 6, bandReps: 4 }, { reps: 9, bandReps: 2 }],
      'Dead hang': [{ durationS: 30 }, { durationS: 55 }],
      Running: [{ distanceKm: 3, durationS: 900 }, { distanceKm: 3.2, durationS: 1000 }],
    });
    // Una sesión más nueva pero sin series hechas no cuenta.
    const planned = await createWorkout(db, { date: '2026-11-20' });
    const we = await addWorkoutExercise(db, planned, (await findExerciseByName(db, 'Dumbbell curl'))!.id);
    await addSet(db, we, { weightKg: 99, reps: 1 }, { done: false });

    const last = await getLastSessionValues(db);
    const id = async (name: string) => (await findExerciseByName(db, name))!.id;
    expect(last.get(await id('Dumbbell curl'))).toMatchObject({ date: '2026-11-10', topWeightKg: 12, bestReps: 10 });
    expect(last.get(await id('Pull ups'))).toMatchObject({ bestReps: 9, topWeightKg: null });
    expect(last.get(await id('Dead hang'))).toMatchObject({ bestDurationS: 55 });
    expect(last.get(await id('Running'))).toMatchObject({ distanceKm: 6.2, totalDurationS: 1900 });
    expect(last.has(await id('Squats'))).toBe(false);
  });

  it('a igual fecha gana la sesión más nueva', async () => {
    const db = await createMigratedTestDb();
    await log(db, '2026-11-10', { 'Dumbbell curl': [{ weightKg: 30, reps: 5 }] });
    await log(db, '2026-11-10', { 'Dumbbell curl': [{ weightKg: 10, reps: 5 }] });
    const last = await getLastSessionValues(db);
    expect(last.get((await findExerciseByName(db, 'Dumbbell curl'))!.id)?.topWeightKg).toBe(10);
  });
});
