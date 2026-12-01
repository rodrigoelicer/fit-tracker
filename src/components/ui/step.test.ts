import { describe, expect, it } from 'vitest';

import { roundToStep, stepValue } from './step';

describe('stepValue', () => {
  it('sin ajuste suma o resta el paso tal cual, como siempre', () => {
    expect(stepValue(10, 1, 0.5)).toBe(10.5);
    expect(stepValue(10.5, 1, 1)).toBe(11.5);
    expect(stepValue(5.3, 1, 0.1)).toBe(5.4);
    expect(stepValue(0, -1, 5)).toBe(-5);
  });

  it('con ajuste, + y − llevan al múltiplo del paso siguiente en esa dirección', () => {
    // Una serie de 10.5 reps de la última vez: + da 11 y − da 10.
    expect(stepValue(10.5, 1, 1, true)).toBe(11);
    expect(stepValue(10.5, -1, 1, true)).toBe(10);
    // Ya en la grilla se mueve un paso entero.
    expect(stepValue(10, 1, 1, true)).toBe(11);
    expect(stepValue(10, -1, 1, true)).toBe(9);
    expect(stepValue(0.5, -1, 1, true)).toBe(0);
    // El ruido de coma flotante no saca un valor de la grilla.
    expect(stepValue(5.3, 1, 0.1, true)).toBe(5.4);
    expect(stepValue(5.3, -1, 0.1, true)).toBe(5.2);
    expect(stepValue(10.25, 1, 0.5, true)).toBe(10.5);
  });

  it('roundToStep quita el ruido de los decimales', () => {
    expect(roundToStep(0.1 + 0.2, 0.1)).toBe(0.3);
    expect(roundToStep(10.499999999, 0.5)).toBe(10.5);
  });
});
