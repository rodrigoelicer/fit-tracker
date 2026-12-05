/**
 * Geometría del mapa de constancia dibujado como una sola imagen: un trazo por color con todos sus
 * cuadros (en vez de un elemento por día) y el día que queda bajo un toque. Sin React.
 */
import type { DayCategory, DayCell, WeekColumn } from '@/db/consistency';

/** Cómo se pinta un día: con su tipo de entrenamiento, vacío, o futuro (solo el borde). */
export type CellKind = DayCategory | 'empty' | 'future';

export function cellKind(day: DayCell): CellKind | null {
  if (day.beforeStart) return null;
  if (day.inFuture) return 'future';
  return day.category ?? 'empty';
}

/** Un cuadrado de lado `size` con las esquinas redondeadas, como trazo SVG. */
export function roundedSquare(x: number, y: number, size: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, size / 2));
  const side = size - 2 * r;
  return (
    `M${x + r},${y}h${side}a${r},${r} 0 0 1 ${r},${r}v${side}a${r},${r} 0 0 1 ${-r},${r}` +
    `h${-side}a${r},${r} 0 0 1 ${-r},${-r}v${-side}a${r},${r} 0 0 1 ${r},${-r}Z`
  );
}

/** Esquina superior izquierda del cuadro de un día: columna = semana, fila = día de la semana. */
export function cellOrigin(column: number, row: number, step: number): { x: number; y: number } {
  return { x: column * step, y: row * step };
}

/**
 * Un trazo por tipo de cuadro con todos los días de ese tipo. Así el mapa cuesta lo mismo de
 * dibujar con 3 meses que con años de historial.
 */
export function cellPaths(
  columns: readonly WeekColumn[],
  cell: number,
  step: number,
  radius: number,
): Map<CellKind, string> {
  const parts = new Map<CellKind, string[]>();
  columns.forEach((column, c) => {
    column.days.forEach((day, r) => {
      const kind = cellKind(day);
      if (kind === null) return;
      const { x, y } = cellOrigin(c, r, step);
      const list = parts.get(kind) ?? [];
      list.push(roundedSquare(x, y, cell, radius));
      parts.set(kind, list);
    });
  });
  return new Map([...parts].map(([kind, list]) => [kind, list.join('')]));
}

/**
 * El día que se puede elegir bajo un toque en (x, y), medido desde la esquina del mapa. Un toque
 * en el espacio entre cuadros cuenta para el cuadro más cercano. Los días futuros o de antes del
 * periodo no se eligen.
 */
export function dayAt(
  columns: readonly WeekColumn[],
  x: number,
  y: number,
  step: number,
): DayCell | null {
  const column = Math.floor(x / step);
  const row = Math.floor(y / step);
  if (column < 0 || column >= columns.length || row < 0 || row > 6) return null;
  const day = columns[column].days[row];
  return day.inFuture || day.beforeStart ? null : day;
}

/** Posición de un día en el mapa, para marcarlo como elegido. */
export function findCell(
  columns: readonly WeekColumn[],
  date: string,
): { column: number; row: number; day: DayCell } | null {
  for (let column = 0; column < columns.length; column += 1) {
    const row = columns[column].days.findIndex((day) => day.date === date);
    if (row >= 0) return { column, row, day: columns[column].days[row] };
  }
  return null;
}
