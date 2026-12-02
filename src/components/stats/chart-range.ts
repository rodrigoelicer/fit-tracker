/** El periodo que muestra el gráfico de un ejercicio. Funciones puras, para poder probarlas. */
import { addMonths } from '@/domain/dates';

export type ChartRange = '3m' | '1y' | 'all';

/** En el orden del selector, del más corto al más largo. */
export const CHART_RANGES: { key: ChartRange; label: string; months: number | null }[] = [
  { key: '3m', label: '3 months', months: 3 },
  { key: '1y', label: '1 year', months: 12 },
  { key: 'all', label: 'All', months: null },
];

/** Primer día ('YYYY-MM-DD') que entra en el periodo, contando hacia atrás desde hoy. */
export function rangeStart(range: ChartRange, today: string): string | null {
  const months = CHART_RANGES.find((item) => item.key === range)?.months ?? null;
  return months === null ? null : addMonths(today, -months);
}

/** Deja solo lo que cae dentro del periodo. `dateOf` saca la fecha de cada elemento. */
export function filterByRange<T>(
  items: readonly T[],
  dateOf: (item: T) => string,
  range: ChartRange,
  today: string,
): T[] {
  const start = rangeStart(range, today);
  return start === null ? [...items] : items.filter((item) => dateOf(item) >= start);
}

/**
 * El periodo con que se abre el gráfico: 3 meses. Si ahí no hay al menos dos sesiones (lo mínimo
 * para dibujar algo), el periodo más corto que sí las tenga, para no abrir un gráfico vacío en un
 * ejercicio que no se hace hace tiempo.
 */
export function defaultRange(dates: readonly string[], today: string): ChartRange {
  for (const { key } of CHART_RANGES) {
    if (filterByRange(dates, (date) => date, key, today).length >= 2) return key;
  }
  return '3m';
}

/** "the last 3 months", para los avisos de un periodo sin datos suficientes. */
export function rangePhrase(range: ChartRange): string {
  if (range === '3m') return 'the last 3 months';
  if (range === '1y') return 'the last year';
  return 'your history';
}
