/**
 * Textos de la tabla del mes en Progress: la etiqueta con su unidad, los números alineables y la
 * diferencia contra el mes anterior. Sin React, para poder probarlos.
 */
import type { ComparisonLine, ComparisonUnit, DateRange } from '@/db/stats';
import { monthName } from '@/domain/dates';

/**
 * La etiqueta de una línea con su unidad entre paréntesis, así las columnas llevan solo números y
 * se pueden comparar: "Volume (kg)", "Running (km)". Los días y las reps no la llevan: "Pull ups 77"
 * ya se lee como repeticiones.
 */
export function tableLabel(line: Pick<ComparisonLine, 'key' | 'label' | 'unit'>): string {
  if (line.unit === 'días' || line.unit === 'reps') return line.label;
  const name = line.key === 'volume' ? 'Volume' : line.label;
  return `${name} (${line.unit})`;
}

/** Redondeo de la tabla: el volumen en kilos enteros; el resto, con un decimal como mucho. */
function rounded(value: number, unit: ComparisonUnit): number {
  return unit === 'kg' ? Math.round(value) : Math.round(value * 10) / 10;
}

function withThousands(value: number): string {
  const [integer, decimals] = String(value).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimals ? `${grouped}.${decimals}` : grouped;
}

/** Un valor de la tabla, sin unidad: "7,166", "26.9", "77". */
export function tableNumber(value: number, unit: ComparisonUnit): string {
  return withThousands(Math.abs(rounded(value, unit)));
}

/**
 * La diferencia contra el mes anterior: "▲ 2,284" si subió, "▼ 61" si bajó, "=" si quedó igual.
 * Se calcula sobre los números ya redondeados, para que no aparezca un "▲ 0.1" que no se ve en la
 * tabla.
 */
export function differenceText(line: Pick<ComparisonLine, 'unit' | 'current' | 'previous'>): string {
  const diff = rounded(rounded(line.current, line.unit) - rounded(line.previous, line.unit), line.unit);
  if (diff === 0) return '=';
  return `${diff > 0 ? '▲' : '▼'} ${tableNumber(diff, line.unit)}`;
}

function shortMonth(iso: string): string {
  return monthName(iso).slice(0, 3);
}

/** "Dec 1–5", o "Dec 1" el primer día del mes. */
function span(range: DateRange): string {
  const day = Number(range.to.slice(8, 10));
  return day === 1 ? `${shortMonth(range.from)} 1` : `${shortMonth(range.from)} 1–${day}`;
}

/**
 * Los títulos de las dos columnas, que dicen qué se compara: en el mes en curso, los mismos días de
 * los dos meses ("Dec 1–5" y "Nov 1–5"); en un mes cerrado, los meses enteros ("Nov" y "Oct").
 */
export function columnTitles(ranges: {
  current: DateRange;
  previous: DateRange;
  partial: boolean;
}): { current: string; previous: string } {
  if (!ranges.partial) {
    return { current: shortMonth(ranges.current.from), previous: shortMonth(ranges.previous.from) };
  }
  return { current: span(ranges.current), previous: span(ranges.previous) };
}
