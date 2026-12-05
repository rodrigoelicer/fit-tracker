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

/** Lo que muestra la lista de un año: el encabezado de cada mes y, debajo, sus sesiones y notas. */
export type HistoryRow = { type: 'month'; key: string; month: HistoryMonth } | HistoryItem;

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
 * Filas de la lista de un año, todo abierto: no hay meses plegados porque un año cabe en una
 * lista y plegarlo escondía justo lo que se busca.
 */
export function historyRows(year: HistoryYear | undefined): HistoryRow[] {
  if (!year) return [];
  return year.months.flatMap((month): HistoryRow[] => [
    { type: 'month', key: `m${month.key}`, month },
    ...month.items,
  ]);
}

/** Los años con historial y cuántas sesiones tiene cada uno, para el selector de año. */
export function historyYears(years: HistoryYear[]): { year: string; workouts: number }[] {
  return years.map(({ year, workouts }) => ({ year, workouts }));
}
