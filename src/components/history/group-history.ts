import type { DayNote, WorkoutDetail } from '@/db/types';
import { formatMonthYear, monthKey } from '@/domain/dates';

export type HistoryItem =
  | { type: 'workout'; key: string; date: string; workout: WorkoutDetail }
  | { type: 'note'; key: string; date: string; note: DayNote };

export interface HistoryMonth {
  /** 'YYYY-MM' */
  key: string;
  title: string;
  /** Días distintos con algo anotado. */
  days: number;
  workouts: number;
  items: HistoryItem[];
}

export interface HistoryYear {
  year: string;
  days: number;
  workouts: number;
  months: HistoryMonth[];
}

/** Lo que muestra la lista: un año, un mes de un año abierto, o una sesión o nota de un mes abierto. */
export type HistoryRow =
  | { type: 'year'; key: string; group: HistoryYear; expanded: boolean }
  | { type: 'month'; key: string; month: HistoryMonth; expanded: boolean }
  | HistoryItem;

/** Junta sesiones y notas por fecha (más nuevas primero) y las agrupa por año y, dentro, por mes. */
export function groupHistory(workouts: WorkoutDetail[], notes: DayNote[]): HistoryYear[] {
  const items: HistoryItem[] = [
    ...workouts.map(
      (workout): HistoryItem => ({ type: 'workout', key: `w${workout.id}`, date: workout.date, workout }),
    ),
    ...notes.map((note): HistoryItem => ({ type: 'note', key: `n${note.id}`, date: note.date, note })),
  ];
  // Orden estable: a igual fecha, las sesiones quedan antes que las notas.
  items.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));

  const years: HistoryYear[] = [];
  const dates = new Set<string>();
  for (const item of items) {
    const yearKey = item.date.slice(0, 4);
    let year = years[years.length - 1];
    if (!year || year.year !== yearKey) {
      year = { year: yearKey, days: 0, workouts: 0, months: [] };
      years.push(year);
    }
    let month = year.months[year.months.length - 1];
    if (!month || month.key !== monthKey(item.date)) {
      month = {
        key: monthKey(item.date),
        title: formatMonthYear(item.date),
        days: 0,
        workouts: 0,
        items: [],
      };
      year.months.push(month);
    }
    month.items.push(item);
    if (item.type === 'workout') {
      year.workouts += 1;
      month.workouts += 1;
    }
    if (!dates.has(item.date)) {
      dates.add(item.date);
      month.days += 1;
      year.days += 1;
    }
  }
  return years;
}

/**
 * Filas de la lista: todos los años, los meses de los años abiertos y las sesiones de los meses
 * abiertos. `expanded` trae las claves de lo abierto: el año ('2026') o el mes ('2026-11').
 */
export function historyRows(years: HistoryYear[], expanded: ReadonlySet<string>): HistoryRow[] {
  const rows: HistoryRow[] = [];
  for (const group of years) {
    const yearOpen = expanded.has(group.year);
    rows.push({ type: 'year', key: `y${group.year}`, group, expanded: yearOpen });
    if (!yearOpen) continue;
    for (const month of group.months) {
      const monthOpen = expanded.has(month.key);
      rows.push({ type: 'month', key: `m${month.key}`, month, expanded: monthOpen });
      if (monthOpen) rows.push(...month.items);
    }
  }
  return rows;
}
