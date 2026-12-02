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
 * El periodo con que se abre el gráfico: 3 meses. Si ahí no hay ninguna sesión, el periodo más
 * corto que tenga alguna, para no abrir un gráfico vacío en un ejercicio que no se hace hace tiempo.
 */
export function defaultRange(dates: readonly string[], today: string): ChartRange {
  for (const { key } of CHART_RANGES) {
    if (filterByRange(dates, (date) => date, key, today).length >= 1) return key;
  }
  return '3m';
}

/**
 * El tramo de tiempo que abarca el eje del gráfico. Con 3 meses o 1 año es la ventana completa
 * hasta hoy, haya o no sesiones en sus extremos; con "all" va de la primera sesión a la última.
 * `dates` son las fechas que se van a dibujar, en orden.
 */
export function rangeDomain(
  range: ChartRange,
  dates: readonly string[],
  today: string,
): { from: string; to: string } {
  const first = dates[0] ?? today;
  const last = dates[dates.length - 1] ?? today;
  const start = rangeStart(range, today);
  if (start === null) return { from: first, to: last };
  return { from: start, to: last > today ? last : today };
}

/** "the last 3 months", para los avisos de un periodo sin datos suficientes. */
export function rangePhrase(range: ChartRange): string {
  if (range === '3m') return 'the last 3 months';
  if (range === '1y') return 'the last year';
  return 'your history';
}
