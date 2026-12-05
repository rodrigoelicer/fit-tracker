/**
 * Fechas de calendario como texto 'YYYY-MM-DD' en hora local.
 * No se usa `toLocaleDateString`/`Intl`: no es confiable en el motor de JS del teléfono.
 */

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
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

/** "Fri 27 Nov" */
export function formatDayShort(iso: string): string {
  const { month, day } = parts(iso);
  return `${DAYS_SHORT[parseIsoDate(iso).getDay()]} ${day} ${MONTHS_SHORT[month - 1]}`;
}

/** "Fri 27 Nov 2026" */
export function formatDayWithYear(iso: string): string {
  return `${formatDayShort(iso)} ${parts(iso).year}`;
}

/**
 * "Fri 27 Nov" si la fecha es del año en curso y "Fri 27 Nov 2021" si no, para que una fecha
 * antigua no se confunda con una reciente.
 */
export function formatDayAuto(iso: string, today = todayIso()): string {
  return parts(iso).year === parts(today).year ? formatDayShort(iso) : formatDayWithYear(iso);
}

/** "Friday 27 November" */
export function formatDayLong(iso: string): string {
  const { month, day } = parts(iso);
  return `${DAYS_LONG[parseIsoDate(iso).getDay()]} ${day} ${MONTHS_LONG[month - 1]}`;
}

/** "November" */
export function monthName(iso: string): string {
  return MONTHS_LONG[parts(iso).month - 1];
}

/** "November 2026" */
export function formatMonthYear(iso: string): string {
  return `${monthName(iso)} ${parts(iso).year}`;
}

/** Días de calendario entre dos fechas (redondeado: un cambio de hora no suma ni resta un día). */
function daysBetween(from: string, to: string): number {
  return Math.round((parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / 86_400_000);
}

/**
 * Hace cuánto fue una fecha, en una palabra o dos: "today", "yesterday", "5 days ago", "3 weeks
 * ago", "4 months ago", "2 years ago". Cuanto más antigua, más gruesa la unidad: "hace 40 días" no
 * dice más que "hace 6 semanas". Una fecha futura cuenta como hoy.
 */
export function formatAgo(iso: string, today = todayIso()): string {
  const days = daysBetween(iso, today);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  // Se redondea (no se trunca) para que 60 días sean 2 meses y 730 días, 2 años, sin "1 months".
  if (days < 730) return `${Math.round(days / 30.4375)} months ago`;
  // Los años se cuentan en el calendario (aniversarios), no en días: 730 días pueden ser 1,999 años.
  const a = parts(iso);
  const b = parts(today);
  const anniversary = b.month > a.month || (b.month === a.month && b.day >= a.day);
  return `${Math.max(2, b.year - a.year - (anniversary ? 0 : 1))} years ago`;
}
