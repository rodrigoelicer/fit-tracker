/**
 * Fechas de calendario como texto 'YYYY-MM-DD' en hora local.
 * No se usa `toLocaleDateString`/`Intl`: no es confiable en el motor de JS del teléfono.
 */

const DAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DAYS_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS_SHORT = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];
const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function parts(iso: string): { year: number; month: number; day: number } {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return { year, month, day };
}

export function toIsoDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

/** Medianoche local de esa fecha. */
export function parseIsoDate(iso: string): Date {
  const { year, month, day } = parts(iso);
  return new Date(year, month - 1, day);
}

export function addDays(iso: string, days: number): string {
  const { year, month, day } = parts(iso);
  return toIsoDate(new Date(year, month - 1, day + days));
}

export function daysInMonth(iso: string): number {
  const { year, month } = parts(iso);
  return new Date(year, month, 0).getDate();
}

/** Suma meses y recorta el día al largo del mes de llegada: 2026-03-31 −1 mes → 2026-02-28. */
export function addMonths(iso: string, months: number): string {
  const { year, month, day } = parts(iso);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  const first = `${pad(targetYear, 4)}-${pad(targetMonth)}-01`;
  return `${pad(targetYear, 4)}-${pad(targetMonth)}-${pad(Math.min(day, daysInMonth(first)))}`;
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-${pad(daysInMonth(iso))}`;
}

/** 'YYYY-MM' */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** "vie 27 nov" */
export function formatDayShort(iso: string): string {
  const { month, day } = parts(iso);
  return `${DAYS_SHORT[parseIsoDate(iso).getDay()]} ${day} ${MONTHS_SHORT[month - 1]}`;
}

/** "viernes 27 de noviembre" */
export function formatDayLong(iso: string): string {
  const { month, day } = parts(iso);
  return `${DAYS_LONG[parseIsoDate(iso).getDay()]} ${day} de ${MONTHS_LONG[month - 1]}`;
}

/** "noviembre" */
export function monthName(iso: string): string {
  return MONTHS_LONG[parts(iso).month - 1];
}

/** "Noviembre 2026" */
export function formatMonthYear(iso: string): string {
  const name = monthName(iso);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${parts(iso).year}`;
}
