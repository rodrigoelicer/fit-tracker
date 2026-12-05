import { describe, expect, it } from 'vitest';

import { applyImport, planImport } from '@/domain/notes-import';
import { parseNotes } from '@/domain/notes-parser';

import { getConsistency, type Consistency, type DayCell } from './consistency';
import type { Db } from './database';
import { addDayNote, addSet, addWorkoutExercise, createWorkout, findExerciseByName } from './repo';
import { createMigratedTestDb, REAL_NOTES } from './testing';

// 2026-11-29 es domingo; la semana actual va del 23 al 29.
const TODAY = '2026-11-29';

interface Seed {
  date: string;
  title?: string;
  finished?: boolean;
  /** [ejercicio, series hechas, series planificadas] en orden. */
  exercises?: [string, number, number?][];
}

async function seed(db: Db, items: Seed[]): Promise<number[]> {
  const ids: number[] = [];
  for (const item of items) {
    const id = await createWorkout(db, {
      date: item.date,
      title: item.title ?? null,
      finishedAt: item.finished === false ? null : `${item.date}T10:00:00.000Z`,
    });
    ids.push(id);
    for (const [name, done, planned = 0] of item.exercises ?? []) {
      const exercise = (await findExerciseByName(db, name))!;
      const weId = await addWorkoutExercise(db, id, exercise.id);
      for (let i = 0; i < done; i += 1) await addSet(db, weId, { reps: 10 });
      for (let i = 0; i < planned; i += 1) await addSet(db, weId, { reps: 10 }, { done: false });
    }
  }
  return ids;
}

function cell(result: Consistency, date: string): DayCell {
  const found = result.weeks.flatMap((week) => week.days).find((day) => day.date === date);
  if (!found) throw new Error(`sin celda ${date}`);
  return found;
}

describe('getConsistency (casos armados)', () => {
  it('la categoría dominante es la que tiene más series hechas', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-24', exercises: [['Dumbbell curl', 2], ['Pull ups', 5]] },
    ]);
    const result = await getConsistency(db, TODAY, 2);
    expect(cell(result, '2026-11-24')).toMatchObject({ category: 'calistenia', summary: 'Dumbbell curl · Pull ups' });
    expect(result.byCategory).toEqual({ fuerza: 0, calistenia: 1, cardio: 0, otro: 0 });
  });

  it('cuenta las series de todas las sesiones del día', async () => {
    const db = await createMigratedTestDb();
    const [first] = await seed(db, [
      { date: '2026-11-24', exercises: [['Dumbbell curl', 2]] },
      { date: '2026-11-24', exercises: [['Push ups', 3]] },
    ]);
    const result = await getConsistency(db, TODAY, 2);
    expect(cell(result, '2026-11-24')).toMatchObject({ category: 'calistenia', workoutId: first });
  });

  it('en empate gana la categoría del primer ejercicio', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-24', exercises: [['Running', 1], ['Dead hang', 1]] },
      { date: '2026-11-25', exercises: [['Dead hang', 1], ['Running', 1]] },
    ]);
    const result = await getConsistency(db, TODAY, 2);
    expect(cell(result, '2026-11-24').category).toBe('cardio');
    expect(cell(result, '2026-11-25').category).toBe('calistenia');
  });

  it('una sesión solo con título es "otro" y muestra el título', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [{ date: '2026-11-24', title: 'Gym - legs' }]);
    const result = await getConsistency(db, TODAY, 2);
    expect(cell(result, '2026-11-24')).toMatchObject({ category: 'otro', summary: 'Gym - legs' });
    expect(result.byCategory.otro).toBe(1);
  });

  it('las series planificadas no cuentan', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-24', finished: false, exercises: [['Dumbbell curl', 0, 3]] },
      { date: '2026-11-25', exercises: [['Dumbbell curl', 1, 0], ['Running', 0, 4]] },
    ]);
    const result = await getConsistency(db, TODAY, 2);
    expect(cell(result, '2026-11-24')).toMatchObject({ category: null, workoutId: null });
    expect(cell(result, '2026-11-25')).toMatchObject({ category: 'fuerza', summary: 'Dumbbell curl' });
  });

  it('una sesión en curso con una serie hecha cuenta', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [{ date: TODAY, finished: false, exercises: [['Running', 1, 2]] }]);
    const result = await getConsistency(db, TODAY, 2);
    expect(cell(result, TODAY)).toMatchObject({ category: 'cardio' });
  });

  it('los días después de hoy son futuros y vacíos; las semanas empiezan el lunes', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-22', exercises: [['Dumbbell curl', 1]] }, // domingo: semana anterior
      { date: '2026-11-23', exercises: [['Dumbbell curl', 1]] }, // lunes: semana actual
    ]);
    const result = await getConsistency(db, '2026-11-25', 2); // miércoles
    expect(result.weeks.map((week) => week.monday)).toEqual(['2026-11-16', '2026-11-23']);
    expect(result.weeks.every((week) => week.days.length === 7)).toBe(true);
    expect(result.weeks.map((week) => week.trainedDays)).toEqual([1, 1]);
    expect(result.weeks[0].days[6].date).toBe('2026-11-22');
    expect(result.weeks[1].days[0].date).toBe('2026-11-23');
    const flags = result.weeks[1].days.map((day) => day.inFuture);
    expect(flags).toEqual([false, false, false, true, true, true, true]);
    expect(result.weeks[1].days[6]).toMatchObject({ category: null, workoutId: null });
  });

  it('una sesión futura no se cuenta', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [{ date: '2026-11-27', exercises: [['Dumbbell curl', 1]] }]);
    const result = await getConsistency(db, '2026-11-25', 2);
    expect(result.trainedDays).toBe(0);
  });

  it('la racha cuenta semanas seguidas y tolera la semana actual vacía', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-03', exercises: [['Dumbbell curl', 1]] }, // semana del 2
      { date: '2026-11-10', exercises: [['Dumbbell curl', 1]] }, // semana del 9
      { date: '2026-11-17', exercises: [['Dumbbell curl', 1]] }, // semana del 16
    ]);
    // Semana actual (23) vacía: la racha termina en la anterior.
    expect((await getConsistency(db, TODAY, 5)).streakWeeks).toBe(3);

    await seed(db, [{ date: '2026-11-24', exercises: [['Dumbbell curl', 1]] }]);
    expect((await getConsistency(db, TODAY, 5)).streakWeeks).toBe(4);

    // Un hueco corta la racha.
    const gap = await createMigratedTestDb();
    await seed(gap, [
      { date: '2026-11-10', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-24', exercises: [['Dumbbell curl', 1]] },
    ]);
    expect((await getConsistency(gap, TODAY, 5)).streakWeeks).toBe(1);
    expect((await getConsistency(await createMigratedTestDb(), TODAY, 5)).streakWeeks).toBe(0);
  });

  it('el promedio es días entrenados por semana con un decimal', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-16', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-17', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-18', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-24', exercises: [['Dumbbell curl', 1]] },
    ]);
    const result = await getConsistency(db, TODAY, 3);
    expect(result.trainedDays).toBe(4);
    expect(result.averageDaysPerWeek).toBe(1.3);
  });

  it('las notas del día se unen y aparecen aunque no se haya entrenado', async () => {
    const db = await createMigratedTestDb();
    await addDayNote(db, '2026-11-25', 'Sore knee');
    await addDayNote(db, '2026-11-25', 'Descanso');
    const result = await getConsistency(db, TODAY, 2);
    expect(cell(result, '2026-11-25')).toMatchObject({ note: 'Sore knee · Descanso', category: null });
    expect(cell(result, '2026-11-26').note).toBeNull();
  });
});

describe('getConsistency por periodo', () => {
  it('desde una fecha: la primera semana parte ese día y lo anterior no se muestra ni se cuenta', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-08-31', exercises: [['Dumbbell curl', 1]] }, // lunes, antes del inicio
      { date: '2026-09-05', exercises: [['Dumbbell curl', 1]] }, // sábado, dentro
    ]);
    const result = await getConsistency(db, TODAY, { from: '2026-09-04' });
    expect(result.weeks[0].monday).toBe('2026-08-31');
    expect(result.weeks[result.weeks.length - 1].monday).toBe('2026-11-23');
    expect(result.weeks[0].days.map((day) => day.beforeStart)).toEqual([
      true, true, true, true, false, false, false,
    ]);
    expect(cell(result, '2026-08-31')).toMatchObject({ category: null, workoutId: null });
    expect(cell(result, '2026-09-05').category).toBe('fuerza');
    expect(result.trainedDays).toBe(1);
  });

  it('todo el historial parte en la semana de la primera sesión o nota', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2022-03-10', exercises: [['Running', 1]] },
      { date: '2026-11-24', exercises: [['Running', 1]] },
    ]);
    const result = await getConsistency(db, TODAY, 'all');
    expect(result.weeks[0].monday).toBe('2022-03-07');
    expect(result.weeks[0].days[3]).toMatchObject({ date: '2022-03-10', category: 'cardio' });
    expect(result.trainedDays).toBe(2);

    await addDayNote(db, '2021-12-01', 'Start');
    expect((await getConsistency(db, TODAY, 'all')).weeks[0].monday).toBe('2021-11-29');
  });

  it('la racha se cuenta en todo el historial, aunque el periodo sea más corto', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-03', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-10', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-17', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-24', exercises: [['Dumbbell curl', 1]] },
    ]);
    const result = await getConsistency(db, TODAY, 2);
    expect(result.weeks).toHaveLength(2);
    expect(result.streakWeeks).toBe(4);
  });

  it('el promedio no cuenta los días de esta semana que todavía no pasan', async () => {
    const db = await createMigratedTestDb();
    await seed(db, [
      { date: '2026-11-16', exercises: [['Dumbbell curl', 1]] },
      { date: '2026-11-23', exercises: [['Dumbbell curl', 1]] },
    ]);
    // Miércoles: van 7 + 3 días, o sea 10/7 semanas, y 2 días entrenados.
    expect((await getConsistency(db, '2026-11-25', 2)).averageDaysPerWeek).toBe(1.4);
  });

  it('sin sesiones ni notas no hay historial; con solo una nota, sí', async () => {
    const db = await createMigratedTestDb();
    expect((await getConsistency(db, TODAY, 'all')).hasHistory).toBe(false);
    await addDayNote(db, '2026-11-25', 'Rest');
    expect((await getConsistency(db, TODAY, 2)).hasHistory).toBe(true);
  });
});

describe.skipIf(REAL_NOTES === null)('getConsistency con el historial real', () => {
  it('coincide con el cálculo hecho a mano sobre las notas', async () => {
    const notes = REAL_NOTES ?? '';
    const db = await createMigratedTestDb();
    await applyImport(db, await planImport(db, parseNotes(notes, TODAY)));
    const result = await getConsistency(db, TODAY);

    expect(result.weeks).toHaveLength(18);
    expect(result.weeks[0].monday).toBe('2026-07-27');
    expect(result.weeks[17].monday).toBe('2026-11-23');
    expect(result.weeks.flatMap((week) => week.days).some((day) => day.inFuture)).toBe(false);
    expect(result.weeks.slice(-4).map((week) => [week.monday, week.trainedDays])).toEqual([
      ['2026-11-02', 5],
      ['2026-11-09', 4],
      ['2026-11-16', 1],
      ['2026-11-23', 4],
    ]);
    expect(cell(result, '2026-11-26').category).toBe('calistenia');
    expect(cell(result, '2026-11-24').category).toBe('cardio');
    expect(cell(result, '2026-11-27').category).toBe('fuerza');
    expect(cell(result, '2026-11-12').category).toBe('cardio');
    expect(cell(result, '2026-08-30').category).toBe('otro');
    expect(cell(result, '2026-11-25').category).toBeNull();
    expect(cell(result, '2026-08-10')).toMatchObject({ note: expect.any(String), category: null });
    // La semana del 2026-08-10 no tiene ningún día entrenado, así que la racha son las
    // 15 semanas desde el 2026-08-17. (La expectativa original era 18, pero contradice la celda
    // del 2026-08-10 sin entrenamiento: ver el informe.)
    expect(result.weeks[2].trainedDays).toBe(0);
    expect(result.streakWeeks).toBe(15);
  });
});
