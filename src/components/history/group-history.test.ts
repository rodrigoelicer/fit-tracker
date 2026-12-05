import { describe, expect, it } from 'vitest';

import type { DayNote, WorkoutDetail } from '@/db/types';

import { groupHistory, historyRows, historyYears } from './group-history';

const workout = (id: number, date: string) => ({ id, date }) as WorkoutDetail;
const note = (id: number, date: string) => ({ id, date, text: 'x' }) as DayNote;

const years = groupHistory(
  [workout(1, '2022-01-05'), workout(2, '2026-11-30'), workout(3, '2026-11-30'), workout(4, '2026-10-02'), workout(5, '2021-12-31')],
  [note(1, '2026-11-30'), note(2, '2026-08-10')],
);

describe('groupHistory', () => {
  it('agrupa por año y por mes, de lo más nuevo a lo más antiguo', () => {
    expect(years.map((y) => [y.year, y.workouts, y.days])).toEqual([
      ['2026', 3, 3],
      ['2022', 1, 1],
      ['2021', 1, 1],
    ]);
    expect(
      years[0].months.map((m) => [m.key, m.title, m.days, m.workouts, m.items.map((i) => i.key)]),
    ).toEqual([
      ['2026-11', 'November 2026', 1, 2, ['w2', 'w3', 'n1']],
      ['2026-10', 'October 2026', 1, 1, ['w4']],
      ['2026-08', 'August 2026', 1, 0, ['n2']],
    ]);
  });
});

describe('historyRows', () => {
  it('un año trae sus meses y, debajo de cada uno, sus sesiones y notas', () => {
    expect(historyRows(years[0]).map((row) => row.key)).toEqual([
      'm2026-11',
      'w2',
      'w3',
      'n1',
      'm2026-10',
      'w4',
      'm2026-08',
      'n2',
    ]);
  });

  it('sin año no hay filas', () => {
    expect(historyRows(undefined)).toEqual([]);
  });
});

describe('historyYears', () => {
  it('lista los años, del más nuevo al más antiguo, con sus sesiones', () => {
    expect(historyYears(years)).toEqual([
      { year: '2026', workouts: 3 },
      { year: '2022', workouts: 1 },
      { year: '2021', workouts: 1 },
    ]);
  });
});
