import { describe, expect, it } from 'vitest';

import type { ExerciseSessionPoint } from '@/db/stats';
import type { Exercise } from '@/db/types';

import { buildTiles } from './exercise-tiles';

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

const summary = (tiles: ReturnType<typeof buildTiles>) =>
  tiles.map((tile) => [tile.label, tile.value, tile.date ?? null, tile.workoutId ?? null]);

describe('buildTiles', () => {
  it('con peso: el máximo lleva a la primera sesión que lo alcanzó y la última a la última', () => {
    const series = [
      point({ workoutId: 10, date: '2025-03-01', topWeightKg: 40 }),
      point({ workoutId: 11, date: '2025-06-01', topWeightKg: 50 }),
      point({ workoutId: 12, date: '2026-10-02', topWeightKg: 50 }),
      point({ workoutId: 13, date: '2026-11-20', topWeightKg: 45 }),
    ];
    expect(summary(buildTiles(exercise({}), series, today))).toEqual([
      ['Max weight', '50 kg', 'Sun 1 Jun 2025', 11],
      ['Last workout', '45 kg', 'Fri 20 Nov', 13],
      ['Workouts', '4', null, null],
    ]);
  });

  it('peso del cuerpo: la mejor serie y la sesión con más reps llevan a su sesión', () => {
    const series = [
      point({ workoutId: 1, date: '2026-10-01', reps: 30, bestReps: 12 }),
      point({ workoutId: 2, date: '2026-11-01', reps: 34, bestReps: 11 }),
    ];
    const tiles = buildTiles(exercise({ usesWeight: false, category: 'calistenia' }), series, today);
    expect(summary(tiles)).toEqual([
      ['Best set', '12', 'Thu 1 Oct', 1],
      ['Most reps in a workout', '34', 'Sun 1 Nov', 2],
      ['Workouts', '2', null, null],
    ]);
  });

  it('cardio: la distancia más larga y el mejor ritmo (el menor) llevan a su sesión; el total no', () => {
    const series = [
      point({ workoutId: 1, date: '2026-10-01', distanceKm: 5, paceSPerKm: 330 }),
      point({ workoutId: 2, date: '2026-10-08', distanceKm: 6, paceSPerKm: 345 }),
      point({ workoutId: 3, date: '2026-10-15', distanceKm: 4, paceSPerKm: 300 }),
    ];
    const tiles = buildTiles(exercise({ kind: 'cardio', category: 'cardio' }), series, today);
    expect(tiles.map((tile) => [tile.label, tile.workoutId ?? null])).toEqual([
      ['Longest distance', 2],
      ['Total', null],
      ['Best pace', 3],
      ['Workouts', null],
    ]);
  });

  it('tiempo: el mejor tiempo lleva a su sesión', () => {
    const series = [
      point({ workoutId: 4, bestDurationS: 60 }),
      point({ workoutId: 5, bestDurationS: 90 }),
    ];
    const tiles = buildTiles(exercise({ kind: 'timed', category: 'calistenia' }), series, today);
    expect(tiles[0]).toMatchObject({ label: 'Best time', workoutId: 5 });
  });

  it('sin sesiones, ninguna tarjeta lleva a ninguna parte', () => {
    const tiles = buildTiles(exercise({}), [], today);
    expect(tiles.every((tile) => tile.workoutId === undefined)).toBe(true);
    expect(tiles.map((tile) => tile.value)).toEqual(['–', '–', '0']);
  });
});
