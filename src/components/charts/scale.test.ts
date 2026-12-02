import { describe, expect, it } from 'vitest';

import { formatMonthShort } from './month-label';
import { dayNumber, linearScale, monthTicks, nearestIndex, niceTicks } from './scale';

describe('niceTicks', () => {
  it('no aplana pesos entre 4.5 y 11.5', () => {
    const { ticks, min, max } = niceTicks(4.5, 11.5);
    expect(min).toBeGreaterThan(0);
    expect(min).toBeLessThanOrEqual(4.5);
    expect(max).toBeGreaterThanOrEqual(11.5);
    expect(ticks.length).toBeLessThanOrEqual(6);
  });
  it('con zero empieza en 0', () => {
    expect(niceTicks(3, 97, 3, true).min).toBe(0);
  });
  it('con medias repeticiones el máximo queda dentro del eje', () => {
    const { min, max, ticks } = niceTicks(0, 31.5, 3, true);
    expect(min).toBe(0);
    expect(max).toBeGreaterThanOrEqual(31.5);
    expect(ticks.every((t) => Number.isFinite(t))).toBe(true);
  });
  it('maneja un valor único', () => {
    const t = niceTicks(10, 10);
    expect(t.min).toBeLessThan(10);
    expect(t.max).toBeGreaterThan(10);
  });
});

describe('helpers', () => {
  it('linearScale', () => {
    expect(linearScale(0, 10, 0, 100)(5)).toBe(50);
    expect(linearScale(3, 3, 0, 100)(3)).toBe(50);
  });
  it('dayNumber', () => {
    expect(dayNumber('2026-03-01') - dayNumber('2026-02-28')).toBe(1);
  });
  it('nearestIndex', () => {
    expect(nearestIndex([0, 10, 20], 12)).toBe(1);
    expect(nearestIndex([], 1)).toBe(-1);
  });
  it('monthTicks evita encimes', () => {
    const ticks = monthTicks(['2026-08-30', '2026-09-01', '2026-09-10', '2026-10-01'], [0, 10, 50, 100], 30);
    expect(ticks.map((t) => t.month)).toEqual(['2026-08', '2026-10']);
  });
  it('monthTicks marca la primera etiqueta visible de cada año', () => {
    const dates = ['2021-11-05', '2021-12-03', '2022-01-10', '2022-02-01', '2026-10-01'];
    const ticks = monthTicks(dates, [0, 40, 80, 120, 160], 30);
    expect(ticks.map((t) => [t.month, t.showYear])).toEqual([
      ['2021-11', true],
      ['2021-12', false],
      ['2022-01', true],
      ['2022-02', false],
      ['2026-10', true],
    ]);
  });
  it('monthTicks prefiere el comienzo de un año a un mes cualquiera que le quede encima', () => {
    // Diciembre de 2021 y enero de 2022 no caben juntos: se queda enero, que trae el año nuevo.
    const dates = ['2021-10-05', '2021-12-20', '2022-01-02', '2022-02-01'];
    const ticks = monthTicks(dates, [0, 50, 60, 110], 30);
    expect(ticks.map((t) => [t.month, t.showYear])).toEqual([
      ['2021-10', true],
      ['2022-01', true],
      ['2022-02', false],
    ]);
  });
  it('monthTicks deja el año más reciente cuando dos comienzos de año no caben juntos', () => {
    // Una sola sesión en 2023, pegada a las de 2026.
    const dates = ['2022-11-05', '2022-12-03', '2023-01-10', '2026-08-01', '2026-09-01', '2026-10-01'];
    const ticks = monthTicks(dates, [0, 40, 50, 55, 70, 90], 30);
    expect(ticks.map((t) => [t.month, t.showYear])).toEqual([
      ['2022-11', true],
      ['2026-08', true],
      ['2026-10', false],
    ]);
  });
  it('las marcas de mes van en inglés', () => {
    expect(['2026-08', '2026-09', '2027-01'].map(formatMonthShort)).toEqual(['Aug', 'Sep', 'Jan']);
  });
});
