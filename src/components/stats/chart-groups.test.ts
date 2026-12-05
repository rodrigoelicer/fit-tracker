import { describe, expect, it } from 'vitest';

import type { ExerciseSessionPoint } from '@/db/stats';

import { groupingFor, groupItems } from './chart-groups';
import type { MetricItem } from './exercise-metrics';

function item(workoutId: number, date: string, reps: number, bandReps = 0): MetricItem {
  const point: ExerciseSessionPoint = {
    workoutId,
    date,
    label: null,
    sets: 3,
    topWeightKg: null,
    volumeKg: 0,
    reps,
    bandReps,
    bestReps: null,
    bestDurationS: null,
    totalDurationS: 0,
    distanceKm: 0,
    paceSPerKm: null,
  };
  return { point, value: reps + bandReps };
}

const items = [
  item(1, '2026-10-27', 20, 4), // martes: semana del 26 de octubre
  item(2, '2026-10-30', 24, 0), // viernes, misma semana
  item(3, '2026-11-03', 25, 2), // semana del 2 de noviembre
  item(4, '2026-11-26', 25, 0),
];

describe('groupingFor', () => {
  it('por sesión en 3 meses y en los gráficos de línea; por semana o mes en barras largas', () => {
    expect(groupingFor('3m', 'bar')).toBe('session');
    expect(groupingFor('1y', 'bar')).toBe('week');
    expect(groupingFor('all', 'bar')).toBe('month');
    expect(groupingFor('all', 'line')).toBe('session');
  });
});

describe('groupItems', () => {
  it('por sesión deja cada sesión tal cual, con su fecha', () => {
    const entries = groupItems(items, 'session');
    expect(entries.map((e) => [e.key, e.date, e.value, e.sessions, e.title])).toEqual([
      ['w1', '2026-10-27', 24, 1, 'Tue 27 Oct 2026'],
      ['w2', '2026-10-30', 24, 1, 'Fri 30 Oct 2026'],
      ['w3', '2026-11-03', 27, 1, 'Tue 3 Nov 2026'],
      ['w4', '2026-11-26', 25, 1, 'Thu 26 Nov 2026'],
    ]);
  });

  it('por semana promedia las sesiones de cada semana y va a mitad de semana', () => {
    const entries = groupItems(items, 'week');
    expect(entries.map((e) => [e.key, e.date, e.value, e.sessions, e.title])).toEqual([
      ['2026-10-26', '2026-10-29', 24, 2, 'Week of Mon 26 Oct 2026'],
      ['2026-11-02', '2026-11-05', 27, 1, 'Week of Mon 2 Nov 2026'],
      ['2026-11-23', '2026-11-26', 25, 1, 'Week of Mon 23 Nov 2026'],
    ]);
    // Los segmentos usan el promedio de reps sin ayuda y con banda.
    expect([entries[0].point.reps, entries[0].point.bandReps]).toEqual([22, 2]);
  });

  it('por mes promedia las sesiones de cada mes, con un decimal, y va a mitad de mes', () => {
    const entries = groupItems(items, 'month');
    expect(entries.map((e) => [e.key, e.date, e.value, e.sessions, e.title])).toEqual([
      ['2026-10', '2026-10-15', 24, 2, 'October 2026'],
      ['2026-11', '2026-11-15', 26, 2, 'November 2026'],
    ]);
    expect([entries[1].point.reps, entries[1].point.bandReps]).toEqual([25, 1]);
    const thirds = groupItems([item(1, '2026-01-05', 10), item(2, '2026-01-06', 10), item(3, '2026-01-07', 11)], 'month');
    expect(thirds[0].value).toBe(10.3);
  });
});
