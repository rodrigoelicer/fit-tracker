/** Matemática de los gráficos: funciones puras, sin React, para poder probarlas. */

/** Escala lineal de un dominio a un rango. Si el dominio es un solo valor, devuelve el punto medio. */
export function linearScale(
  d0: number,
  d1: number,
  r0: number,
  r1: number,
): (value: number) => number {
  if (d0 === d1) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

/** Paso "redondo" (1, 2, 2.5, 5 × 10^n) igual o mayor que el paso crudo. */
export function niceStep(rawStep: number): number {
  if (!(rawStep > 0)) return 1;
  const exponent = Math.floor(Math.log10(rawStep));
  const base = 10 ** exponent;
  const fraction = rawStep / base;
  const nice = [1, 2, 2.5, 5, 10].find((candidate) => fraction <= candidate + 1e-9) ?? 10;
  return nice * base;
}

export interface Ticks {
  ticks: number[];
  min: number;
  max: number;
}

/**
 * Marcas del eje Y con valores redondos. `min` baja al múltiplo del paso inmediato inferior y
 * `max` sube al superior, de modo que todos los datos quedan dentro. Con `zero` el eje empieza en 0.
 */
export function niceTicks(min: number, max: number, intervals = 3, zero = false): Ticks {
  let lo = zero ? Math.min(0, min) : min;
  let hi = max;
  if (hi - lo < 1e-9) {
    const pad = Math.abs(hi) * 0.1 || 1;
    lo = zero ? lo : lo - pad;
    hi = hi + pad;
  }
  const step = niceStep((hi - lo) / intervals);
  const start = Math.floor(lo / step + 1e-9) * step;
  const end = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  const count = Math.round((end - start) / step);
  for (let i = 0; i <= count; i += 1) ticks.push(Number((start + i * step).toFixed(6)));
  return { ticks, min: ticks[0], max: ticks[ticks.length - 1] };
}

/** Días desde 1970 de una fecha 'YYYY-MM-DD' (sin zona horaria, para que el eje de tiempo no se corra). */
export function dayNumber(iso: string): number {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Índice del valor de `xs` más cercano a `x` (-1 si no hay). */
export function nearestIndex(xs: readonly number[], x: number): number {
  let best = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < xs.length; i += 1) {
    const distance = Math.abs(xs[i] - x);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

export interface TimeTick {
  /** Día que marca ('YYYY-MM-DD'): el inicio del eje o el primero de un mes. */
  date: string;
  /** Con marcas cada uno o más años la etiqueta es el año; si no, el mes. */
  yearly: boolean;
  /** En marcas de mes: es la primera del eje o la primera de un año nuevo, y debajo va el año. */
  showYear: boolean;
}

/** Cada cuántos meses puede ir una marca, de más a menos detalle. */
const TICK_STEPS = [1, 2, 3, 6, 12, 24, 60, 120];
const DAYS_PER_MONTH = 30.44;

function monthIndex(iso: string): number {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}

function firstOfMonth(index: number): string {
  const year = String(Math.floor(index / 12)).padStart(4, '0');
  return `${year}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

/**
 * Cada cuántos meses van las marcas del eje X: el intervalo más fino (1, 2, 3 o 6 meses, 1 año o
 * más) que deje al menos `minGap` píxeles entre marcas en un eje de `plotWidth` píxeles.
 */
export function tickStep(from: string, to: string, plotWidth: number, minGap: number): number {
  const span = Math.max(1, dayNumber(to) - dayNumber(from));
  const pixelsPerMonth = (plotWidth / span) * DAYS_PER_MONTH;
  return TICK_STEPS.find((months) => months * pixelsPerMonth >= minGap) ?? TICK_STEPS[TICK_STEPS.length - 1];
}

/**
 * Corre el inicio del eje hacia atrás hasta la marca anterior (el 1 de enero si las marcas son
 * por año, el primer día del mes si son por mes), para que la primera sesión quede después de una
 * marca y su año (o su mes) se vea en el eje. Se usa en el periodo completo; en 3 meses y 1 año el
 * eje abarca exactamente el periodo.
 */
export function alignedStart(from: string, to: string, plotWidth: number, minGap: number): string {
  let start = from.slice(0, 10);
  // Correr el inicio alarga el eje y puede pedir marcas más espaciadas: se repite hasta que cuadre.
  for (let i = 0; i < 4; i += 1) {
    const step = tickStep(start, to, plotWidth, minGap);
    const index = monthIndex(from);
    const aligned = firstOfMonth(index - (((index % step) + step) % step));
    if (aligned === start) break;
    start = aligned;
  }
  return start;
}

/**
 * Marcas del eje X para el periodo `from`–`to`, a intervalos regulares del calendario y no donde
 * haya sesiones: así un tramo sin entrenar también tiene sus marcas (ver `tickStep`). La primera
 * marca va siempre en el inicio del eje, con su año, para que se lea desde cuándo parte el
 * gráfico; las marcas regulares que le quedarían encima se omiten. Después, el año vuelve a
 * aparecer en la primera marca de cada año nuevo.
 */
export function timeTicks(from: string, to: string, plotWidth: number, minGap: number): TimeTick[] {
  const step = tickStep(from, to, plotWidth, minGap);
  const yearly = step >= 12;
  const first = from.slice(0, 10);
  const end = to.slice(0, 10);
  const span = Math.max(1, dayNumber(end) - dayNumber(first));
  const pixelsFromStart = (date: string) => ((dayNumber(date) - dayNumber(first)) / span) * plotWidth;

  const dates = [first];
  for (let index = monthIndex(first); index <= monthIndex(end); index += 1) {
    if (index % step !== 0) continue;
    const date = firstOfMonth(index);
    if (date > first && date <= end && pixelsFromStart(date) >= minGap) dates.push(date);
  }

  return dates.map((date, i) => ({
    date,
    yearly,
    showYear: !yearly && (i === 0 || dates[i - 1].slice(0, 4) !== date.slice(0, 4)),
  }));
}

export const BAR_MAX = 24;
const BAR_MIN = 2;

/**
 * Ancho de las barras: el que cabe entre las dos sesiones más cercanas, dentro de un mínimo y un
 * máximo. En un periodo largo las sesiones de días seguidos quedan a menos del mínimo y sus barras
 * se tocan; lo que se ve entonces es la silueta de cada temporada.
 */
export function barWidthFor(xs: readonly number[]): number {
  let closest = Infinity;
  for (let i = 1; i < xs.length; i += 1) {
    const gap = Math.abs(xs[i] - xs[i - 1]);
    // Dos sesiones el mismo día caen en el mismo punto: no cuentan.
    if (gap > 0.01) closest = Math.min(closest, gap);
  }
  return Math.max(BAR_MIN, Math.min(closest * 0.7, BAR_MAX));
}

/** Más días que esto entre dos sesiones (unos 2 meses) y el gráfico de línea no las une. */
export const LINE_GAP_DAYS = 62;

/**
 * El trazo de un gráfico de línea: une cada sesión con la anterior, salvo cuando entre las dos
 * pasaron más de `maxGapDays` días. Ahí la línea se corta, para no dibujar una progresión que no
 * existió (por ejemplo, años sin entrenar); los puntos se siguen dibujando.
 */
export function linePath(
  points: readonly { date: string; x: number; y: number }[],
  maxGapDays = LINE_GAP_DAYS,
): string {
  return points
    .map((point, i) => {
      const jump = i === 0 || dayNumber(point.date) - dayNumber(points[i - 1].date) > maxGapDays;
      return `${jump ? 'M' : 'L'}${point.x},${point.y}`;
    })
    .join(' ');
}

