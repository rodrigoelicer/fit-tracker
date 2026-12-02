import { describe, expect, it } from 'vitest';

import { defaultRange, filterByRange, rangeDomain, rangeStart } from './chart-range';

const today = '2026-12-01';
const same = (date: string) => date;

describe('rangeStart', () => {
  it('cuenta los meses hacia atrás desde hoy, y "all" no tiene inicio', () => {
    expect(rangeStart('3m', today)).toBe('2026-09-01');
    expect(rangeStart('1y', today)).toBe('2025-12-01');
    expect(rangeStart('all', today)).toBeNull();
  });

  it('recorta el día cuando el mes de llegada es más corto', () => {
    expect(rangeStart('3m', '2026-05-31')).toBe('2026-02-28');
  });
});

describe('filterByRange', () => {
  const dates = ['2021-03-04', '2025-11-30', '2025-12-01', '2026-08-31', '2026-09-01', '2026-11-26'];

  it('incluye el primer día del periodo y deja fuera el anterior', () => {
    expect(filterByRange(dates, same, '3m', today)).toEqual(['2026-09-01', '2026-11-26']);
    expect(filterByRange(dates, same, '1y', today)).toEqual([
      '2025-12-01',
      '2026-08-31',
      '2026-09-01',
      '2026-11-26',
    ]);
  });

  it('con "all" devuelve todo', () => {
    expect(filterByRange(dates, same, 'all', today)).toEqual(dates);
  });

  it('saca la fecha de cada elemento con la función que recibe', () => {
    const items = [{ when: '2020-01-01' }, { when: '2026-11-01' }];
    expect(filterByRange(items, (item) => item.when, '3m', today)).toEqual([{ when: '2026-11-01' }]);
  });
});

describe('defaultRange', () => {
  it('abre en 3 meses cuando ahí hay alguna sesión', () => {
    expect(defaultRange(['2021-03-04', '2026-11-26'], today)).toBe('3m');
  });

  it('si no, pasa al periodo más corto que tenga alguna', () => {
    expect(defaultRange(['2021-03-04', '2026-02-01', '2026-06-01'], today)).toBe('1y');
    expect(defaultRange(['2021-03-04', '2022-03-04'], today)).toBe('all');
  });

  it('queda en 3 meses si no hay ninguna sesión', () => {
    expect(defaultRange([], today)).toBe('3m');
  });
});

describe('rangeDomain', () => {
  const dates = ['2026-10-03', '2026-11-26'];

  it('con 3 meses o 1 año abarca la ventana completa hasta hoy', () => {
    expect(rangeDomain('3m', dates, today)).toEqual({ from: '2026-09-01', to: '2026-12-01' });
    expect(rangeDomain('1y', dates, today)).toEqual({ from: '2025-12-01', to: '2026-12-01' });
  });

  it('con "all" va de la primera sesión a la última', () => {
    expect(rangeDomain('all', ['2021-08-08', '2022-03-04'], today)).toEqual({
      from: '2021-08-08',
      to: '2022-03-04',
    });
  });

  it('una sesión con fecha posterior a hoy sigue quedando dentro', () => {
    expect(rangeDomain('3m', ['2026-12-05'], today).to).toBe('2026-12-05');
  });
});

