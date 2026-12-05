import { describe, expect, it } from 'vitest';

import {
  addDays,
  addMonths,
  daysInMonth,
  endOfMonth,
  formatAgo,
  formatDayLong,
  formatDayShort,
  formatMonthYear,
  monthKey,
  monthName,
  parseIsoDate,
  startOfMonth,
  toIsoDate,
  todayIso,
} from './dates';

describe('dates', () => {
  it('convierte entre Date y texto en hora local', () => {
    expect(toIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    const parsed = parseIsoDate('2026-11-27');
    expect([parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), parsed.getHours()]).toEqual([
      2026, 10, 27, 0,
    ]);
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('suma días cruzando mes y año', () => {
    expect(addDays('2026-11-29', 2)).toBe('2026-12-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('suma meses recortando el día', () => {
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2024-03-31', -1)).toBe('2024-02-29');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-11-10', 0)).toBe('2026-11-10');
  });

  it('calcula inicio, fin y largo del mes', () => {
    expect(startOfMonth('2026-11-27')).toBe('2026-11-01');
    expect(endOfMonth('2026-11-27')).toBe('2026-11-30');
    expect(endOfMonth('2026-02-03')).toBe('2026-02-28');
    expect(daysInMonth('2024-02-10')).toBe(29);
    expect(monthKey('2026-11-27')).toBe('2026-11');
  });

  it('da formatos en inglés, con el día antes del mes', () => {
    expect(formatDayShort('2026-11-27')).toBe('Fri 27 Nov');
    expect(formatDayLong('2026-11-27')).toBe('Friday 27 November');
    expect(formatDayLong('2026-11-30')).toBe('Monday 30 November');
    expect(formatMonthYear('2026-11-27')).toBe('November 2026');
    expect(monthName('2026-11-27')).toBe('November');
    expect(formatDayShort('2026-11-25')).toBe('Wed 25 Nov');
    expect(formatDayShort('2026-08-02')).toBe('Sun 2 Aug');
  });
});

describe('formatAgo', () => {
  const today = '2026-12-04';
  it('hoy, ayer y días', () => {
    expect(formatAgo('2026-12-04', today)).toBe('today');
    expect(formatAgo('2026-12-05', today)).toBe('today');
    expect(formatAgo('2026-12-03', today)).toBe('yesterday');
    expect(formatAgo('2026-12-02', today)).toBe('2 days ago');
    expect(formatAgo('2026-11-21', today)).toBe('13 days ago');
  });
  it('semanas de 14 a 59 días', () => {
    expect(formatAgo('2026-11-20', today)).toBe('2 weeks ago');
    expect(formatAgo('2026-10-07', today)).toBe('8 weeks ago');
  });
  it('meses desde 60 días hasta menos de 2 años', () => {
    expect(formatAgo('2026-10-05', today)).toBe('2 months ago');
    expect(formatAgo('2026-06-04', today)).toBe('6 months ago');
    expect(formatAgo('2024-12-05', today)).toBe('24 months ago');
  });
  it('años desde 2 años', () => {
    expect(formatAgo('2024-12-04', today)).toBe('2 years ago');
    expect(formatAgo('2021-12-04', today)).toBe('5 years ago');
  });
});
