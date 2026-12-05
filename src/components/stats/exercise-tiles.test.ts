import { describe, expect, it } from 'vitest';

import type { ExerciseSessionPoint } from '@/db/stats';
import type { Exercise } from '@/db/types';

import { buildBestMark } from './exercise-tiles';

const today = '2026-12-04';

function exercise(values: Partial<Exercise>): Exercise {
  return {
    id: 1,
    name: 'Test',
    kind: 'strength',
    category: 'fuerza',
    usesWeight: true,
    usesBand: false,
    restSeconds: 150,
    ...values,
  };
}

function point(values: Partial<ExerciseSessionPoint>): ExerciseSessionPoint {
  return {
    workoutId: 1,
    date: '2026-11-01',
    label: null,
    sets: 3,
    topWeightKg: null,
    volumeKg: 0,
    reps: 0,
    bandReps: 0,
    bestReps: null,
    bestDurationS: null,
    totalDurationS: 0,
    distanceKm: 0,
    paceSPerKm: null,
    ...values,
  };
}

describe('buildBestMark', () => {
  it('con peso: el máximo lleva a la primera sesión que lo alcanzó', () => {
    const series = [
      point({ workoutId: 10, date: '2025-03-01', topWeightKg: 40 }),
      point({ workoutId: 11, date: '2025-06-01', topWeightKg: 50 }),
      point({ workoutId: 12, date: '2026-10-02', topWeightKg: 50 }),
      point({ workoutId: 13, date: '2026-11-20', topWeightKg: 45 }),
    ];
    expect(buildBestMark(exercise({}), series, today)).toEqual({
      label: 'Max weight',
      value: '50 kg',
      date: 'Sun 1 Jun 2025',
      workoutId: 11,
    });
  });

  it('peso del cuerpo: la mejor serie, en reps', () => {
    const series = [
      point({ workoutId: 1, date: '2026-10-01', reps: 30, bestReps: 12 }),
      point({ workoutId: 2, date: '2026-11-01', reps: 34, bestReps: 11 }),
    ];
    const mark = buildBestMark(exercise({ usesWeight: false, category: 'calistenia' }), series, today);
    expect(mark).toEqual({ label: 'Best set', value: '12 reps', date: 'Thu 1 Oct', workoutId: 1 });
  });

  it('cardio: la distancia más larga', () => {
    const series = [
      point({ workoutId: 1, date: '2026-10-01', distanceKm: 5 }),
      point({ workoutId: 2, date: '2026-10-08', distanceKm: 6.2 }),
      point({ workoutId: 3, date: '2026-10-15', distanceKm: 4 }),
    ];
    const mark = buildBestMark(exercise({ kind: 'cardio', category: 'cardio' }), series, today);
    expect(mark).toMatchObject({ label: 'Longest distance', value: '6.2 km', workoutId: 2 });
  });

  it('tiempo: el mejor tiempo', () => {
    const series = [
      point({ workoutId: 4, bestDurationS: 60 }),
      point({ workoutId: 5, bestDurationS: 90 }),
    ];
    const mark = buildBestMark(exercise({ kind: 'timed', category: 'calistenia' }), series, today);
    expect(mark).toMatchObject({ label: 'Best time', value: '90 s', workoutId: 5 });
  });

  it('sin sesiones, o sin ninguna con el valor, no hay marca', () => {
    expect(buildBestMark(exercise({}), [], today)).toBeNull();
    expect(buildBestMark(exercise({}), [point({ topWeightKg: null })], today)).toBeNull();
  });
});
