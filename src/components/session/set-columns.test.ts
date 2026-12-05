import { describe, expect, it } from 'vitest';

import { setColumns } from './set-columns';

const values = (exercise: Parameters<typeof setColumns>[0], sets: Parameters<typeof setColumns>[1]) => {
  const columns = setColumns(exercise, sets);
  return {
    labels: columns.map((column) => column.label),
    rows: sets.map((set) => columns.map((column) => column.value(set))),
  };
};

describe('setColumns', () => {
  it('con peso: kg y reps, con medias repeticiones', () => {
    const result = values({ kind: 'strength', usesWeight: true, usesBand: false }, [
      { weightKg: 13.5, reps: 10 },
      { weightKg: 13.5, reps: 8.5 },
    ]);
    expect(result.labels).toEqual(['kg', 'reps']);
    expect(result.rows).toEqual([
      ['13.5', '10'],
      ['13.5', '8.5'],
    ]);
  });

  it('peso del cuerpo con banda: reps y reps con banda, sin columna de peso si nadie lo lleva', () => {
    const result = values({ kind: 'strength', usesWeight: false, usesBand: true }, [
      { reps: 8, bandReps: null },
      { reps: 6, bandReps: 2 },
    ]);
    expect(result.labels).toEqual(['reps', 'with band']);
    expect(result.rows).toEqual([
      ['8', '–'],
      ['6', '2'],
    ]);
  });

  it('peso agregado solo cuando alguna serie lo lleva', () => {
    const result = values({ kind: 'strength', usesWeight: false, usesBand: false }, [
      { reps: 8, weightKg: 10 },
      { reps: 8, weightKg: null },
    ]);
    expect(result.labels).toEqual(['reps', '+kg']);
    expect(result.rows).toEqual([
      ['8', '+10'],
      ['8', '–'],
    ]);
  });

  it('por tiempo y cardio', () => {
    expect(values({ kind: 'timed', usesWeight: false, usesBand: false }, [{ durationS: 60 }])).toEqual({
      labels: ['time'],
      rows: [['60 s']],
    });
    expect(
      values({ kind: 'cardio', usesWeight: false, usesBand: false }, [{ distanceKm: 5, durationS: 1710 }]),
    ).toEqual({ labels: ['km', 'time'], rows: [['5', '28:30']] });
  });

  it('una serie sin valor todavía muestra la raya', () => {
    expect(values({ kind: 'strength', usesWeight: true, usesBand: false }, [{}]).rows).toEqual([['–', '–']]);
  });
});
