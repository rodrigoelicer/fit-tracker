/**
 * Lo que muestra el inicio sobre el progreso: la semana en curso, la barra del mes y el último
 * récord si es reciente. Sin React, para poder probarlo.
 */
import type { DayCell } from '@/db/consistency';
import type { RecordEvent } from '@/db/records';
import { addDays } from '@/domain/dates';

/** De lunes a domingo, como el mapa de constancia. */
export const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

/**
 * Cómo se pinta un día de la semana: entrenado (lleno), pasado sin entrenar (anillo tenue), hoy
 * todavía sin entrenar (anillo marcado) o por venir (punto chico).
 */
export type WeekDayState = 'trained' | 'missed' | 'today' | 'future';

export interface WeekDay {
  date: string;
  letter: string;
  state: WeekDayState;
  isToday: boolean;
  /** La sesión de ese día, que se abre al tocarlo; null si no se entrenó. */
  workoutId: number | null;
}

/** Los siete días de la semana en curso. Si hoy ya se entrenó, se pinta lleno como los demás. */
export function weekDays(
  days: readonly Pick<DayCell, 'date' | 'category' | 'inFuture' | 'workoutId'>[],
  today: string,
): WeekDay[] {
  return days.map((day, index) => {
    const isToday = day.date === today;
    const state: WeekDayState =
      day.category !== null ? 'trained' : isToday ? 'today' : day.inFuture ? 'future' : 'missed';
    return {
      date: day.date,
      letter: WEEKDAY_LETTERS[index],
      state,
      isToday,
      workoutId: state === 'trained' ? day.workoutId : null,
    };
  });
}

/** "16 weeks in a row"; null sin racha. */
export function streakText(weeks: number): string | null {
  if (weeks <= 0) return null;
  return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} in a row`;
}

export interface MonthPace {
  /** Parte llena de la barra, de 0 a 1: los días de este mes. */
  fill: number;
  /** Dónde iba el mes anterior a la misma fecha, de 0 a 1; null si ese mes iba en cero. */
  mark: number | null;
}

/**
 * La barra del mes en la escala del mayor de los dos: si este mes va adelante, la barra se llena y
 * la marca del mes anterior queda antes del final; si va atrás, la marca queda al final y falta
 * barra para llegar.
 */
export function monthPace(current: number, previous: number): MonthPace {
  const top = Math.max(current, previous);
  if (top <= 0) return { fill: 0, mark: null };
  return { fill: current / top, mark: previous > 0 ? previous / top : null };
}

/** Cuántos días atrás un récord todavía se celebra en el inicio. */
export const RECENT_RECORD_DAYS = 14;

/**
 * El último récord, si es de los últimos `days` días; si no, nada: el inicio solo lo muestra
 * mientras es noticia. `events` viene del más antiguo al más nuevo, como lo entrega
 * `listRecordEvents`.
 */
export function latestRecord(
  events: readonly RecordEvent[],
  today: string,
  days = RECENT_RECORD_DAYS,
): RecordEvent | null {
  const last = events.at(-1);
  if (!last) return null;
  return last.date >= addDays(today, -days) ? last : null;
}
