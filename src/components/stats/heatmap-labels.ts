/** Etiquetas del mapa de constancia (meses arriba y, si abarca varios años, los años). Sin React. */
import type { WeekColumn } from '@/db/consistency';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface AxisLabel {
  /** Columna (semana) donde va la etiqueta. */
  index: number;
  text: string;
}

/** Primer día que se muestra de la semana: la primera puede empezar después del lunes. */
export function shownDay(column: WeekColumn): string {
  return column.days.find((day) => !day.beforeStart)?.date ?? column.monday;
}

/**
 * Una etiqueta en la columna donde cambia `keyOf`, sin que dos se pisen: si no caben juntas, la
 * primera (que suele ser un mes o un año cortado) cede su lugar a la siguiente.
 */
function changeLabels(
  columns: readonly WeekColumn[],
  step: number,
  labelWidth: number,
  keyOf: (day: string) => string,
  textOf: (day: string) => string,
): AxisLabel[] {
  const minColumns = Math.ceil(labelWidth / Math.max(step, 1));
  const labels: AxisLabel[] = [];
  columns.forEach((column, index) => {
    const day = shownDay(column);
    if (index > 0 && keyOf(shownDay(columns[index - 1])) === keyOf(day)) return;
    const last = labels[labels.length - 1];
    if (last && index - last.index < minColumns) {
      if (labels.length === 1) labels.pop();
      else return;
    }
    labels.push({ index, text: textOf(day) });
  });
  return labels;
}

/** El mes en la primera columna de cada mes. */
export function monthLabels(columns: readonly WeekColumn[], step: number, labelWidth: number): AxisLabel[] {
  return changeLabels(
    columns,
    step,
    labelWidth,
    (day) => day.slice(0, 7),
    (day) => MONTHS[Number(day.slice(5, 7)) - 1],
  );
}

/**
 * El año en la primera columna y en la primera de cada año nuevo, solo si el mapa abarca más de un
 * año; si todo es del mismo año no hace falta.
 */
export function yearLabels(columns: readonly WeekColumn[], step: number, labelWidth: number): AxisLabel[] {
  if (columns.length === 0) return [];
  const first = shownDay(columns[0]).slice(0, 4);
  const last = shownDay(columns[columns.length - 1]).slice(0, 4);
  if (first === last) return [];
  const year = (day: string) => day.slice(0, 4);
  return changeLabels(columns, step, labelWidth, year, year);
}

/**
 * Las etiquetas de año que se ven con el mapa deslizado `scrollX` píxeles: el año de la primera
 * semana visible, fijo a la izquierda (así siempre se sabe de qué año es lo que se ve), y los años
 * que empiezan más a la derecha sin pisarlo. `left` es la posición dentro del mapa completo.
 */
export function visibleYearLabels(
  columns: readonly WeekColumn[],
  step: number,
  labelWidth: number,
  scrollX: number,
): { left: number; text: string }[] {
  const labels = yearLabels(columns, step, labelWidth);
  if (labels.length === 0) return [];
  const first = Math.min(columns.length - 1, Math.max(0, Math.floor(scrollX / step)));
  const pinned = { left: Math.max(0, scrollX), text: shownDay(columns[first]).slice(0, 4) };
  const rest = labels
    .map((label) => ({ left: label.index * step, text: label.text }))
    .filter((label) => label.left >= pinned.left + labelWidth);
  return [pinned, ...rest];
}

