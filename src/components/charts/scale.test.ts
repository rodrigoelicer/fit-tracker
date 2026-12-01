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
  it('las marcas de mes van en inglés', () => {
    expect(['2026-08', '2026-09', '2027-01'].map(formatMonthShort)).toEqual(['Aug', 'Sep', 'Jan']);
  });
});
