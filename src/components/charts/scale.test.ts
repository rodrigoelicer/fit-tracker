import { describe, expect, it } from 'vitest';

import { formatMonthShort } from './month-label';
import {
  alignedStart,
  barWidthFor,
  linePath,
  dayNumber,
  linearScale,
  nearestIndex,
  niceTicks,
  timeTicks,
} from './scale';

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
  it('las marcas de mes van en inglés', () => {
    expect(['2026-08', '2026-09', '2027-01'].map(formatMonthShort)).toEqual(['Aug', 'Sep', 'Jan']);
  });
});

describe('timeTicks', () => {
  const summary = (from: string, to: string, width: number) =>
    timeTicks(from, to, width, 40).map((t) => [t.date, t.yearly, t.showYear]);

  it('en tres meses marca cada mes, con el año bajo la primera marca', () => {
    expect(summary('2026-09-01', '2026-12-01', 300)).toEqual([
      ['2026-09-01', false, true],
      ['2026-10-01', false, false],
      ['2026-11-01', false, false],
      ['2026-12-01', false, false],
    ]);
  });

  it('si el periodo empieza a mitad de mes, la primera marca va en el inicio con su año', () => {
    // Tres meses contados desde el 4 de diciembre: el eje parte el 4 de septiembre.
    expect(summary('2026-09-04', '2026-12-04', 300)).toEqual([
      ['2026-09-04', false, true],
      ['2026-10-01', false, false],
      ['2026-11-01', false, false],
      ['2026-12-01', false, false],
    ]);
  });

  it('en un año espacia los meses; omite la marca que quedaría encima del inicio', () => {
    // El 1 de enero queda a menos de 40 px del 1 de diciembre: el año 2026 pasa a marzo.
    expect(summary('2025-12-01', '2026-12-01', 300)).toEqual([
      ['2025-12-01', false, true],
      ['2026-03-01', false, true],
      ['2026-05-01', false, false],
      ['2026-07-01', false, false],
      ['2026-09-01', false, false],
      ['2026-11-01', false, false],
    ]);
    expect(summary('2025-10-15', '2026-04-15', 300).filter((t) => t[2]).map((t) => t[0])).toEqual([
      '2025-10-15',
      '2026-01-01',
    ]);
  });

  it('en varios años marca cada año, también los que no tienen sesiones', () => {
    expect(summary('2021-02-09', '2026-11-26', 300)).toEqual([
      ['2021-02-09', true, false],
      ['2022-01-01', true, false],
      ['2023-01-01', true, false],
      ['2024-01-01', true, false],
      ['2025-01-01', true, false],
      ['2026-01-01', true, false],
    ]);
  });

  it('con muchos años espacia las marcas en vez de encimarlas', () => {
    const ticks = timeTicks('2010-01-01', '2026-12-01', 300, 40);
    expect(ticks.map((t) => t.date.slice(0, 4))).toEqual(['2010', '2015', '2020', '2025']);
  });

  it('si el periodo no contiene ningún comienzo de mes, marca su inicio con el año', () => {
    expect(summary('2026-11-05', '2026-11-26', 300)).toEqual([['2026-11-05', false, true]]);
  });

  it('un periodo de un solo día no falla', () => {
    expect(summary('2026-11-05', '2026-11-05', 300)).toEqual([['2026-11-05', false, true]]);
  });
});

describe('barWidthFor', () => {
  it('usa el espacio entre las dos sesiones más cercanas', () => {
    expect(barWidthFor([0, 20, 30, 80])).toBeCloseTo(7);
  });

  it('no pasa del máximo con pocas barras ni baja del mínimo cuando están pegadas', () => {
    expect(barWidthFor([50])).toBe(24);
    expect(barWidthFor([0, 200])).toBe(24);
    expect(barWidthFor([0, 0.5, 1])).toBe(2);
  });

  it('dos sesiones el mismo día no achican las barras', () => {
    expect(barWidthFor([0, 60, 60, 120])).toBe(24);
  });
});

describe('alignedStart', () => {
  it('con marcas por año, el eje parte el 1 de enero del año de la primera sesión', () => {
    const start = alignedStart('2022-03-10', '2026-11-29', 300, 40);
    expect(start).toBe('2022-01-01');
    expect(timeTicks(start, '2026-11-29', 300, 40).map((t) => t.date.slice(0, 4))).toEqual([
      '2022', '2023', '2024', '2025', '2026',
    ]);
  });

  it('con marcas por mes, el eje parte el primer día del mes de la primera sesión', () => {
    const start = alignedStart('2021-08-08', '2022-03-04', 300, 40);
    expect(start).toBe('2021-08-01');
    const ticks = timeTicks(start, '2022-03-04', 300, 40);
    expect(ticks[0]).toEqual({ date: '2021-08-01', yearly: false, showYear: true });
  });

  it('con marcas cada dos meses (enero, marzo, …, noviembre), vuelve a la marca anterior', () => {
    const start = alignedStart('2025-12-20', '2026-11-29', 300, 40);
    expect(start).toBe('2025-11-01');
    expect(timeTicks(start, '2026-11-29', 300, 40).slice(0, 2).map((t) => t.date)).toEqual([
      '2025-11-01',
      '2026-01-01',
    ]);
  });

  it('si la primera sesión ya cae en una marca, no cambia', () => {
    expect(alignedStart('2026-09-01', '2026-11-29', 300, 40)).toBe('2026-09-01');
  });
});

describe('linePath', () => {
  const at = (date: string, x: number) => ({ date, x, y: 10 });

  it('une las sesiones con menos de 2 meses entre ellas', () => {
    expect(linePath([at('2026-09-01', 0), at('2026-10-15', 50), at('2026-11-30', 100)])).toBe(
      'M0,10 L50,10 L100,10',
    );
  });

  it('corta la línea cuando pasan más de 2 meses, y la retoma después', () => {
    const path = linePath([
      at('2022-01-10', 0),
      at('2022-02-01', 10),
      at('2026-07-20', 200),
      at('2026-08-01', 210),
    ]);
    expect(path).toBe('M0,10 L10,10 M200,10 L210,10');
  });

  it('62 días exactos todavía se unen; 63 ya no', () => {
    expect(linePath([at('2026-01-01', 0), at('2026-03-04', 10)])).toBe('M0,10 L10,10');
    expect(linePath([at('2026-01-01', 0), at('2026-03-05', 10)])).toBe('M0,10 M10,10');
  });
});

