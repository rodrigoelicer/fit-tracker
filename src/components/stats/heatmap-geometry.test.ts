import { describe, expect, it } from 'vitest';

import type { DayCell, WeekColumn } from '@/db/consistency';
import { addDays } from '@/domain/dates';

import { cellPaths, dayAt, findCell, roundedSquare } from './heatmap-geometry';

/** Dos semanas desde el lunes 23 de noviembre de 2026, con hoy miércoles 2 de diciembre. */
function columns(): WeekColumn[] {
  return [0, 1].map((w) => {
    const monday = addDays('2026-11-23', 7 * w);
    const days: DayCell[] = Array.from({ length: 7 }, (_, d) => {
      const date = addDays(monday, d);
      return {
        date,
        inFuture: date > '2026-12-02',
        beforeStart: date < '2026-11-25',
        category: date === '2026-11-26' ? 'calistenia' : date === '2026-11-30' ? 'fuerza' : null,
        workoutId: date === '2026-11-26' ? 7 : date === '2026-11-30' ? 8 : null,
        summary: '',
        note: null,
      };
    });
    return { monday, days, trainedDays: 0 };
  });
}

const count = (path: string | undefined) => (path ? path.split('M').length - 1 : 0);

describe('roundedSquare', () => {
  it('arma un cuadrado cerrado con las cuatro esquinas redondeadas', () => {
    expect(roundedSquare(0, 0, 10, 2)).toBe(
      'M2,0h6a2,2 0 0 1 2,2v6a2,2 0 0 1 -2,2h-6a2,2 0 0 1 -2,-2v-6a2,2 0 0 1 2,-2Z',
    );
  });
});

describe('cellPaths', () => {
  it('un trazo por tipo, con un cuadrado por día, y nada para los días antes del periodo', () => {
    const paths = cellPaths(columns(), 10, 13, 2);
    expect(count(paths.get('calistenia'))).toBe(1);
    expect(count(paths.get('fuerza'))).toBe(1);
    // Del 25 al 2 son 8 días; 2 entrenados, 6 vacíos. Del 3 al 6 de diciembre, 4 futuros.
    expect(count(paths.get('empty'))).toBe(6);
    expect(count(paths.get('future'))).toBe(4);
    expect([...paths.keys()].sort()).toEqual(['calistenia', 'empty', 'fuerza', 'future']);
  });

  it('cada cuadro va en su semana (columna) y su día (fila)', () => {
    // El jueves 26 es la fila 3 de la primera columna; el lunes 30, la fila 0 de la segunda.
    const paths = cellPaths(columns(), 10, 13, 2);
    expect(paths.get('calistenia')).toMatch(/^M2,39h/);
    expect(paths.get('fuerza')).toMatch(/^M15,0h/);
  });
});

describe('dayAt y findCell', () => {
  it('devuelve el día bajo el toque, también si cae en el espacio entre cuadros', () => {
    expect(dayAt(columns(), 5, 44, 13)?.date).toBe('2026-11-26');
    expect(dayAt(columns(), 12, 51, 13)?.date).toBe('2026-11-26');
    expect(dayAt(columns(), 14, 1, 13)?.date).toBe('2026-11-30');
  });

  it('no elige días futuros, de antes del periodo ni fuera del mapa', () => {
    expect(dayAt(columns(), 15, 60, 13)).toBeNull(); // viernes 4 de diciembre: futuro
    expect(dayAt(columns(), 5, 5, 13)).toBeNull(); // lunes 23: antes del periodo
    expect(dayAt(columns(), 40, 5, 13)).toBeNull();
    expect(dayAt(columns(), 5, 100, 13)).toBeNull();
  });

  it('encuentra la columna y la fila de un día', () => {
    expect(findCell(columns(), '2026-12-01')).toMatchObject({ column: 1, row: 1 });
    expect(findCell(columns(), '2027-01-01')).toBeNull();
  });
});
