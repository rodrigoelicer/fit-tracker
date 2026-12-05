import { describe, expect, it } from 'vitest';

import type { RecordEvent } from '@/db/records';

import { latestRecord, monthPace, streakText, weekDays } from './home-stats';

let nextWorkout = 100;
const day = (date: string, trained: boolean, inFuture = false) => ({
  date,
  category: trained ? ('fuerza' as const) : null,
  inFuture,
  workoutId: trained ? nextWorkout++ : null,
});

describe('weekDays', () => {
  // Semana del lunes 30 nov al domingo 6 dic de 2026; hoy es jueves 3.
  const week = [
    day('2026-11-30', true),
    day('2026-12-01', true),
    day('2026-12-02', false),
    day('2026-12-03', false),
    day('2026-12-04', false, true),
    day('2026-12-05', false, true),
    day('2026-12-06', false, true),
  ];

  it('entrenados, pasados sin entrenar, hoy y lo que viene, con la letra de cada día', () => {
    expect(weekDays(week, '2026-12-03').map((d) => `${d.letter}:${d.state}`)).toEqual([
      'M:trained',
      'T:trained',
      'W:missed',
      'T:today',
      'F:future',
      'S:future',
      'S:future',
    ]);
  });

  it('solo los días entrenados llevan la sesión que se abre al tocarlos', () => {
    const days = weekDays(week, '2026-12-03');
    expect(days[0].workoutId).toBe(week[0].workoutId);
    expect(days[1].workoutId).toBe(week[1].workoutId);
    expect(days.slice(2).map((d) => d.workoutId)).toEqual([null, null, null, null, null]);
  });

  it('si hoy ya se entrenó, se pinta lleno pero sigue marcado como hoy', () => {
    const trainedToday = week.map((d) => (d.date === '2026-12-03' ? day(d.date, true) : d));
    const today = weekDays(trainedToday, '2026-12-03')[3];
    expect(today).toMatchObject({ state: 'trained', isToday: true });
  });
});

describe('streakText', () => {
  it('nombra la racha en semanas, en singular o plural, y nada sin racha', () => {
    expect(streakText(16)).toBe('16 weeks in a row');
    expect(streakText(1)).toBe('1 week in a row');
    expect(streakText(0)).toBeNull();
  });
});

describe('monthPace', () => {
  it('yendo atrás: la marca del mes anterior al final y la barra sin llegar', () => {
    expect(monthPace(3, 4)).toEqual({ fill: 0.75, mark: 1 });
  });

  it('yendo adelante: la barra llena y la marca antes del final', () => {
    expect(monthPace(6, 3)).toEqual({ fill: 1, mark: 0.5 });
  });

  it('sin nada el mes anterior no hay marca, y sin nada en ninguno la barra va vacía', () => {
    expect(monthPace(2, 0)).toEqual({ fill: 1, mark: null });
    expect(monthPace(0, 0)).toEqual({ fill: 0, mark: null });
  });
});

describe('latestRecord', () => {
  const event = (date: string, exerciseName: string): RecordEvent => ({
    workoutId: 1,
    date,
    exerciseId: 1,
    exerciseName,
    metric: 'weight',
    value: 12,
    previous: 11,
  });

  it('el más nuevo, mientras sea de los últimos 14 días', () => {
    const events = [event('2026-11-01', 'Squats'), event('2026-11-30', 'Dumbbell curl')];
    expect(latestRecord(events, '2026-12-05')?.exerciseName).toBe('Dumbbell curl');
    expect(latestRecord(events, '2026-12-14')?.exerciseName).toBe('Dumbbell curl');
    expect(latestRecord(events, '2026-12-15')).toBeNull();
  });

  it('sin récords no hay nada', () => {
    expect(latestRecord([], '2026-12-05')).toBeNull();
  });
});
