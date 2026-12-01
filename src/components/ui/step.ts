/** Matemática del Stepper: funciones puras, sin React, para poder probarlas. */

/** Evita valores como 10.499999 al sumar pasos decimales. */
export function roundToStep(value: number, step: number): number {
  const decimals = (String(step).split('.')[1] ?? '').length;
  return Number(value.toFixed(Math.max(decimals, 2)));
}

/**
 * Valor después de tocar + (`direction` 1) o − (-1). Con `snap`, un valor que no es múltiplo del
 * paso pasa al múltiplo siguiente en esa dirección: con paso 1, desde 10.5 se llega a 11 o a 10.
 * Sin `snap` se suma o resta el paso tal cual. El resultado no se limita a un mínimo ni a un máximo.
 */
export function stepValue(base: number, direction: 1 | -1, step: number, snap = false): number {
  if (!snap) return roundToStep(base + direction * step, step);
  // El margen evita que 5.3 / 0.1 = 52.99999 cuente como fuera de la grilla.
  const steps = base / step;
  const target = direction > 0 ? Math.floor(steps + 1e-9) + 1 : Math.ceil(steps - 1e-9) - 1;
  return roundToStep(target * step, step);
}
