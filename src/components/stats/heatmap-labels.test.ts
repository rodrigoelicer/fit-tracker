import { describe, expect, it } from 'vitest';

import type { DayCell, WeekColumn } from '@/db/consistency';
import { addDays } from '@/domain/dates';

import { monthLabels, visibleYearLabels, yearLabels } from './heatmap-labels';

/** Semanas seguidas desde el lunes `monday`; los días antes de `start` quedan fuera del periodo. */
function weeks(monday: string, count: number, start = monday): WeekColumn[] {
  return Array.from({ length: count }, (_, w) => {
    const first = addDays(monday, 7 * w);
    const days: DayCell[] = Array.from({ length: 7 }, (_, d) => {
      const date = addDays(first, d);
      return {
        date,
        inFuture: false,
        beforeStart: date < start,
        category: null,
        workoutId: null,
        summary: '',
        note: null,
      };
    });
    return { monday: first, days, trainedDays: 0 };
  });
}

const text = (labels: { index: number; text: string }[]) => labels.map((l) => `${l.index}:${l.text}`);

describe('monthLabels', () => {
  it('la primera columna lleva el mes del primer día que se muestra, no el del lunes', () => {
    // El periodo empieza el viernes 4 de septiembre; la semana parte el lunes 31 de agosto.
    const columns = weeks('2026-08-31', 14, '2026-09-04');
    // La última semana empieza el lunes 30 de noviembre: es de noviembre.
    expect(text(monthLabels(columns, 20, 28))).toEqual(['0:Sep', '5:Oct', '9:Nov']);
  });

  it('si dos meses no caben juntos, el primero cede su lugar', () => {
    // Agosto ocupa dos columnas (24 y 31) y a 10 px por columna su etiqueta no cabe antes de septiembre.
    const columns = weeks('2026-08-24', 6);
    expect(text(monthLabels(columns, 10, 28))).toEqual(['2:Sep']);
  });
});

describe('yearLabels', () => {
  it('sin etiquetas si todo el mapa es del mismo año', () => {
    expect(yearLabels(weeks('2026-08-31', 14, '2026-09-04'), 20, 34)).toEqual([]);
  });

  it('el año en la primera columna y en la primera semana de cada año nuevo', () => {
    // De diciembre de 2025 a diciembre de 2026: la semana del 29 de diciembre aún es de 2025.
    const columns = weeks('2025-12-01', 53, '2025-12-04');
    expect(text(yearLabels(columns, 17, 34))).toEqual(['0:2025', '5:2026']);
  });

  it('en varios años marca cada uno, también los que no tienen sesiones', () => {
    const columns = weeks('2022-03-07', 248);
    expect(yearLabels(columns, 17, 34).map((label) => label.text)).toEqual([
      '2022', '2023', '2024', '2025', '2026',
    ]);
  });
});

describe('visibleYearLabels', () => {
  // De diciembre de 2025 a diciembre de 2026, a 17 px por semana: 2026 empieza en la columna 5.
  const columns = weeks('2025-12-01', 53, '2025-12-04');

  it('sin deslizar: el primer año a la izquierda y el siguiente donde empieza', () => {
    expect(visibleYearLabels(columns, 17, 34, 0)).toEqual([
      { left: 0, text: '2025' },
      { left: 85, text: '2026' },
    ]);
  });

  it('deslizado al final: el año de lo que se ve queda fijo a la izquierda', () => {
    expect(visibleYearLabels(columns, 17, 34, 600)).toEqual([{ left: 600, text: '2026' }]);
  });

  it('el año que empieza pegado al fijo no se muestra encima de él', () => {
    expect(visibleYearLabels(columns, 17, 34, 60)).toEqual([{ left: 60, text: '2025' }]);
  });

  it('nada si todo es del mismo año', () => {
    expect(visibleYearLabels(weeks('2026-08-31', 14, '2026-09-04'), 20, 34, 0)).toEqual([]);
  });
});

