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

export interface MonthTick {
  index: number;
  /** Mes en 'YYYY-MM'. */
  month: string;
}

/**
 * Una etiqueta por mes, en la primera sesión de ese mes, descartando las que quedarían a menos
 * de `minGap` píxeles de la anterior para que nunca se encimen.
 */
export function monthTicks(dates: readonly string[], xs: readonly number[], minGap: number): MonthTick[] {
  const result: MonthTick[] = [];
  let lastMonth = '';
  let lastX = -Infinity;
  for (let i = 0; i < dates.length; i += 1) {
    const month = dates[i].slice(0, 7);
    if (month === lastMonth) continue;
    lastMonth = month;
    if (xs[i] - lastX < minGap) continue;
    result.push({ index: i, month });
    lastX = xs[i];
  }
  return result;
}
