import { describe, expect, it } from 'vitest';

import { columnTitles, differenceText, tableLabel, tableNumber } from './month-table';

describe('tableLabel', () => {
  it('pone la unidad en la etiqueta; los días y las reps van sin ella', () => {
    expect(tableLabel({ key: 'days', label: 'Days trained', unit: 'días' })).toBe('Days trained');
    expect(tableLabel({ key: 'volume', label: 'Volume lifted', unit: 'kg' })).toBe('Volume (kg)');
    expect(tableLabel({ key: 'reps:3', label: 'Pull ups', unit: 'reps' })).toBe('Pull ups');
    expect(tableLabel({ key: 'km:7', label: 'Running', unit: 'km' })).toBe('Running (km)');
    expect(tableLabel({ key: 'min:8', label: 'Indoor cycling', unit: 'min' })).toBe('Indoor cycling (min)');
  });
});

describe('tableNumber', () => {
  it('el volumen en kilos enteros y con separador de miles', () => {
    expect(tableNumber(7165.5, 'kg')).toBe('7,166');
    expect(tableNumber(4882, 'kg')).toBe('4,882');
    expect(tableNumber(1234567, 'kg')).toBe('1,234,567');
  });

  it('el resto con un decimal como mucho', () => {
    expect(tableNumber(26.94, 'km')).toBe('26.9');
    expect(tableNumber(22, 'km')).toBe('22');
    expect(tableNumber(77.5, 'reps')).toBe('77.5');
  });
});

describe('differenceText', () => {
  it('sube, baja o queda igual', () => {
    expect(differenceText({ unit: 'kg', current: 7165.5, previous: 4882 })).toBe('▲ 2,284');
    expect(differenceText({ unit: 'reps', current: 77, previous: 138 })).toBe('▼ 61');
    expect(differenceText({ unit: 'días', current: 17, previous: 17 })).toBe('=');
    expect(differenceText({ unit: 'km', current: 26.9, previous: 22 })).toBe('▲ 4.9');
  });

  it('se calcula sobre lo que muestra la tabla: lo que se redondea igual, queda igual', () => {
    expect(differenceText({ unit: 'kg', current: 100.4, previous: 99.6 })).toBe('=');
    expect(differenceText({ unit: 'km', current: 5.04, previous: 5.01 })).toBe('=');
  });
});

describe('columnTitles', () => {
  it('en el mes en curso, los mismos días de los dos meses', () => {
    expect(
      columnTitles({
        current: { from: '2026-12-01', to: '2026-12-05' },
        previous: { from: '2026-11-01', to: '2026-11-05' },
        partial: true,
      }),
    ).toEqual({ current: 'Dec 1–5', previous: 'Nov 1–5' });
  });

  it('el primer día del mes no lleva rango', () => {
    expect(
      columnTitles({
        current: { from: '2026-12-01', to: '2026-12-01' },
        previous: { from: '2026-11-01', to: '2026-11-01' },
        partial: true,
      }),
    ).toEqual({ current: 'Dec 1', previous: 'Nov 1' });
  });

  it('en un mes cerrado, los meses enteros', () => {
    expect(
      columnTitles({
        current: { from: '2026-11-01', to: '2026-11-30' },
        previous: { from: '2026-10-01', to: '2026-10-31' },
        partial: false,
      }),
    ).toEqual({ current: 'Nov', previous: 'Oct' });
  });
});
