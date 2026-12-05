import { describe, expect, it } from 'vitest';

import type { LastSessionValues } from '@/db/stats';

import { lastSessionValue, recentRecordMetrics } from './exercise-value';

const last = (values: Partial<LastSessionValues> = {}): LastSessionValues => ({
  date: '2026-11-30',
  topWeightKg: null,
  bestReps: null,
  bestDurationS: null,
  distanceKm: 0,
  totalDurationS: 0,
  ...values,
});

describe('lastSessionValue', () => {
  it('con peso: el peso más alto', () => {
    const exercise = { kind: 'strength', usesWeight: true } as const;
    expect(lastSessionValue(exercise, last({ topWeightKg: 10, bestReps: 12 }))).toBe('10 kg');
    expect(lastSessionValue(exercise, last({ topWeightKg: 12.5 }))).toBe('12.5 kg');
  });

  it('con peso pero sin peso anotado en la última sesión: la mejor serie en reps', () => {
    const exercise = { kind: 'strength', usesWeight: true } as const;
    expect(lastSessionValue(exercise, last({ bestReps: 15 }))).toBe('15 reps');
    expect(lastSessionValue(exercise, last())).toBeNull();
  });

  it('con el peso del cuerpo: la mejor serie en reps, sin mirar el peso agregado', () => {
    const exercise = { kind: 'strength', usesWeight: false } as const;
    expect(lastSessionValue(exercise, last({ bestReps: 9, topWeightKg: 10 }))).toBe('9 reps');
    expect(lastSessionValue(exercise, last({ bestReps: 1 }))).toBe('1 rep');
    expect(lastSessionValue(exercise, last())).toBeNull();
  });

  it('por tiempo: el mejor tiempo', () => {
    const exercise = { kind: 'timed', usesWeight: false } as const;
    expect(lastSessionValue(exercise, last({ bestDurationS: 55 }))).toBe('55 s');
    expect(lastSessionValue(exercise, last({ bestDurationS: 150 }))).toBe('2:30');
  });

  it('cardio: la distancia y, sin distancia, la duración', () => {
    const exercise = { kind: 'cardio', usesWeight: false } as const;
    expect(lastSessionValue(exercise, last({ distanceKm: 6.2, totalDurationS: 1900 }))).toBe('6.2 km');
    expect(lastSessionValue(exercise, last({ totalDurationS: 1500 }))).toBe('25:00');
    expect(lastSessionValue(exercise, last())).toBeNull();
  });

  it('sin historial no muestra nada', () => {
    expect(lastSessionValue({ kind: 'strength', usesWeight: true }, undefined)).toBeNull();
  });
});

describe('recentRecordMetrics', () => {
  const events = [
    { exerciseId: 1, metric: 'weight', date: '2026-09-01' },
    { exerciseId: 2, metric: 'reps', date: '2026-11-05' },
    { exerciseId: 3, metric: 'distance', date: '2026-11-04' },
    { exerciseId: 3, metric: 'pace', date: '2026-11-20' },
  ] as const;

  it('deja los ejercicios con récord en los últimos 30 días, con su récord más reciente', () => {
    const map = recentRecordMetrics(events, '2026-12-04');
    expect([...map]).toEqual([
      [2, 'reps'],
      [3, 'pace'],
    ]);
  });

  it('el límite es inclusivo: 30 días atrás todavía cuenta', () => {
    expect(recentRecordMetrics(events, '2026-12-05').has(2)).toBe(true);
    expect(recentRecordMetrics(events, '2026-12-06').has(2)).toBe(false);
  });
});
