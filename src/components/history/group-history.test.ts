import { describe, expect, it } from 'vitest';

import type { DayNote, WorkoutDetail } from '@/db/types';

import { groupHistory, historyRows } from './group-history';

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
    expect(years[0].months.map((m) => [m.key, m.title, m.days, m.items.map((i) => i.key)])).toEqual([
      ['2026-11', 'November 2026', 1, ['w2', 'w3', 'n1']],
      ['2026-10', 'October 2026', 1, ['w4']],
      ['2026-08', 'August 2026', 1, ['n2']],
    ]);
  });
});

describe('historyRows', () => {
  it('con todo cerrado solo quedan los años', () => {
    expect(historyRows(years, new Set()).map((row) => row.key)).toEqual(['y2026', 'y2022', 'y2021']);
  });

  it('un año abierto muestra sus meses y sesiones; los demás siguen cerrados', () => {
    const rows = historyRows(years, new Set(['2022']));
    expect(rows.map((row) => row.key)).toEqual(['y2026', 'y2022', 'm2022-01', 'w1', 'y2021']);
    expect(rows.filter((row) => row.type === 'year').map((row) => row.expanded)).toEqual([false, true, false]);
  });
});
