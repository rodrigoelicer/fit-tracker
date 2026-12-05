/** Constancia: qué días se entrenó y de qué tipo, en semanas que empiezan el lunes. */
import { addDays, parseIsoDate } from '@/domain/dates';

import type { Db } from './database';
import type { ExerciseCategory } from './types';

export type DayCategory = ExerciseCategory | 'otro';

export interface DayCell {
  date: string;
  inFuture: boolean;
  /** Antes del inicio del periodo: la semana empieza antes y ese día no se muestra ni se cuenta. */
  beforeStart: boolean;
  category: DayCategory | null;
  workoutId: number | null;
  summary: string;
  note: string | null;
}

export interface WeekColumn {
  monday: string;
  /** Exactamente 7, de lunes a domingo. */
  days: DayCell[];
  trainedDays: number;
}

export interface Consistency {
  weeks: WeekColumn[];
  trainedDays: number;
  averageDaysPerWeek: number;
  /** Semanas seguidas con algún día entrenado, contadas en todo el historial y no solo en el periodo. */
  streakWeeks: number;
  byCategory: Record<DayCategory, number>;
  /** Hay alguna sesión o nota, en cualquier fecha: si no, no hay nada que mostrar. */
  hasHistory: boolean;
}

/**
 * Qué periodo cubre el mapa: un número de semanas hasta la actual, desde un día (`from`, por
 * ejemplo hace 3 meses) o todo el historial (desde la primera sesión o nota).
 */
export type ConsistencySpan = number | { from: string } | 'all';

export const DEFAULT_WEEKS = 18;

/** Lunes de la semana que contiene la fecha. */
export function mondayOf(iso: string): string {
  const weekday = parseIsoDate(iso).getDay(); // 0 = domingo
  return addDays(iso, -((weekday + 6) % 7));
}

/** Cuántas columnas (semanas de lunes a domingo) van desde la semana de `from` hasta la de `today`. */
export function weeksBetween(from: string, today: string): number {
  const ms = parseIsoDate(mondayOf(today)).getTime() - parseIsoDate(mondayOf(from)).getTime();
  // Redondeo: un cambio de horario hace que una semana dure una hora más o menos.
  return Math.max(1, Math.round(ms / (7 * 86_400_000)) + 1);
}

/** Días entrenados (con una sesión terminada o con alguna serie hecha) hasta hoy, en todo el historial. */
async function trainedDates(db: Db, today: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ date: string }>(
    `SELECT DISTINCT w.date AS date FROM workouts w
     WHERE w.date <= ?
       AND (w.finished_at IS NOT NULL OR EXISTS (
         SELECT 1 FROM workout_exercises we JOIN sets s ON s.workout_exercise_id = we.id
         WHERE we.workout_id = w.id AND s.done = 1))
     ORDER BY w.date`,
    [today],
  );
  return rows.map((row) => row.date);
}

/** Semanas seguidas con algún día entrenado; si la semana actual va vacía, se cuenta desde la anterior. */
function streakFrom(dates: readonly string[], today: string): number {
  const weeks = new Set(dates.map(mondayOf));
  let monday = mondayOf(today);
  if (!weeks.has(monday)) monday = addDays(monday, -7);
  let streak = 0;
  while (weeks.has(monday)) {
    streak += 1;
    monday = addDays(monday, -7);
  }
  return streak;
}

interface Row {
  workoutId: number;
  date: string;
  title: string | null;
  finished: number;
  workoutExerciseId: number | null;
  name: string | null;
  category: ExerciseCategory | null;
  doneSets: number;
}

interface DayAcc {
  workoutId: number;
  trained: boolean;
  titles: string[];
  allNames: string[];
  doneNames: string[];
  counts: Map<ExerciseCategory, number>;
  /** Categorías con series hechas, en el orden en que aparecen los ejercicios. */
  order: ExerciseCategory[];
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export async function getConsistency(
  db: Db,
  today: string,
  span: ConsistencySpan = DEFAULT_WEEKS,
): Promise<Consistency> {
  const history = await trainedDates(db, today);
  const firstNote = await db.getFirstAsync<{ date: string | null }>(
    'SELECT MIN(date) AS date FROM day_notes WHERE date <= ?',
    [today],
  );
  const firstNoteDate = firstNote?.date ?? null;

  const lastMonday = mondayOf(today);
  let start: string;
  if (typeof span === 'number') {
    start = addDays(lastMonday, -7 * (Math.max(1, span) - 1));
  } else if (span === 'all') {
    const candidates = [history[0], firstNoteDate].filter((d): d is string => !!d).sort();
    start = candidates[0] ?? today;
  } else {
    start = span.from > today ? today : span.from;
  }
  const weeks = weeksBetween(start, today);
  const firstMonday = mondayOf(start);
  const lastDay = addDays(lastMonday, 6);

  // Una fila por ejercicio de cada sesión, con sus series hechas; las sesiones sin ejercicios salen con NULL.
  const rows = await db.getAllAsync<Row>(
    `SELECT w.id AS workoutId, w.date AS date, w.title AS title,
            CASE WHEN w.finished_at IS NOT NULL THEN 1 ELSE 0 END AS finished,
            we.id AS workoutExerciseId, e.name AS name, e.category AS category,
            COUNT(s.id) AS doneSets
     FROM workouts w
     LEFT JOIN workout_exercises we ON we.workout_id = w.id
     LEFT JOIN exercises e ON e.id = we.exercise_id
     LEFT JOIN sets s ON s.workout_exercise_id = we.id AND s.done = 1
     WHERE w.date >= ? AND w.date <= ?
     GROUP BY w.id, we.id
     ORDER BY w.date, w.id, we.position, we.id`,
    [firstMonday, lastDay],
  );
  const notes = await db.getAllAsync<{ date: string; text: string }>(
    'SELECT date, text FROM day_notes WHERE date >= ? AND date <= ? ORDER BY date, id',
    [firstMonday, lastDay],
  );

  const days = new Map<string, DayAcc>();
  const workoutsSeen = new Map<number, boolean>(); // id → tiene series hechas o está terminada
  for (const row of rows) {
    if (row.finished || row.doneSets > 0) workoutsSeen.set(row.workoutId, true);
  }
  for (const row of rows) {
    if (!workoutsSeen.has(row.workoutId)) continue;
    let day = days.get(row.date);
    if (!day) {
      day = {
        workoutId: row.workoutId,
        trained: true,
        titles: [],
        allNames: [],
        doneNames: [],
        counts: new Map(),
        order: [],
      };
      days.set(row.date, day);
    }
    if (row.title) day.titles.push(row.title);
    if (row.name && row.category) {
      day.allNames.push(row.name);
      if (row.doneSets > 0) {
        day.doneNames.push(row.name);
        day.counts.set(row.category, (day.counts.get(row.category) ?? 0) + row.doneSets);
        if (!day.order.includes(row.category)) day.order.push(row.category);
      }
    }
  }

  const notesByDate = new Map<string, string[]>();
  for (const note of notes) {
    const list = notesByDate.get(note.date) ?? [];
    list.push(note.text);
    notesByDate.set(note.date, list);
  }

  function dominant(day: DayAcc): DayCategory {
    if (day.order.length === 0) return 'otro';
    const best = Math.max(...day.counts.values());
    // En empate gana la categoría del primer ejercicio (con series hechas) de entre las empatadas.
    return day.order.find((category) => day.counts.get(category) === best) ?? 'otro';
  }

  const byCategory: Record<DayCategory, number> = { fuerza: 0, calistenia: 0, cardio: 0, otro: 0 };
  const columns: WeekColumn[] = [];
  let trainedDays = 0;
  // Días transcurridos dentro del periodo: el promedio no cuenta los que faltan de esta semana.
  let shownDays = 0;
  for (let w = 0; w < weeks; w += 1) {
    const monday = addDays(firstMonday, 7 * w);
    const cells: DayCell[] = [];
    let weekTrained = 0;
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(monday, d);
      const inFuture = date > today;
      const beforeStart = date < start;
      const day = inFuture || beforeStart ? undefined : days.get(date);
      const noteList = beforeStart ? undefined : notesByDate.get(date);
      let category: DayCategory | null = null;
      let summary = '';
      if (day) {
        category = dominant(day);
        const names = unique(day.doneNames.length > 0 ? day.doneNames : day.allNames);
        summary = (names.length > 0 ? names : unique(day.titles)).join(' · ');
        byCategory[category] += 1;
        weekTrained += 1;
      }
      if (!inFuture && !beforeStart) shownDays += 1;
      cells.push({
        date,
        inFuture,
        beforeStart,
        category,
        workoutId: day?.workoutId ?? null,
        summary,
        note: noteList ? noteList.join(' · ') : null,
      });
    }
    trainedDays += weekTrained;
    columns.push({ monday, days: cells, trainedDays: weekTrained });
  }

  return {
    weeks: columns,
    trainedDays,
    averageDaysPerWeek: shownDays > 0 ? Math.round((trainedDays / (shownDays / 7)) * 10) / 10 : 0,
    streakWeeks: streakFrom(history, today),
    byCategory,
    hasHistory: history.length > 0 || firstNoteDate !== null,
  };
}
