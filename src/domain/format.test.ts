import { describe, expect, it } from 'vitest';

import {
  formatChange,
  formatClock,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatSet,
  formatWeight,
  summarizeSets,
} from './format';

const strength = { kind: 'strength' } as const;
const timed = { kind: 'timed' } as const;
const cardio = { kind: 'cardio' } as const;

describe('números y tiempos', () => {
  it('formatea números sin ceros sobrantes', () => {
    expect(formatNumber(10)).toBe('10');
    expect(formatNumber(11.5)).toBe('11.5');
    expect(formatNumber(21.400000000000002)).toBe('21.4');
    expect(formatNumber(1.234)).toBe('1.23');
    expect(formatWeight(11.5)).toBe('11.5 kg');
    expect(formatDistance(5.5)).toBe('5.5 km');
  });

  it('formatea relojes y duraciones', () => {
    expect(formatClock(150)).toBe('2:30');
    expect(formatClock(45)).toBe('0:45');
    expect(formatClock(3600)).toBe('1:00:00');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(60)).toBe('60 s');
    expect(formatDuration(90)).toBe('90 s');
    expect(formatDuration(150)).toBe('2:30');
    expect(formatPace(342)).toBe('5:42 /km');
  });
});

describe('formatSet', () => {
  it('fuerza', () => {
    expect(formatSet({ weightKg: 10, reps: 10 }, strength)).toBe('10 kg × 10');
    expect(formatSet({ reps: 10 }, strength)).toBe('10');
    expect(formatSet({ reps: 9, bandReps: 1 }, strength)).toBe('9 (+1)');
    expect(formatSet({ bandReps: 9 }, strength)).toBe('(+9)');
    expect(formatSet({ reps: 0, bandReps: 9 }, strength)).toBe('(+9)');
    expect(formatSet({ weightKg: 35 }, strength)).toBe('35 kg');
  });

  it('con tiempo y cardio', () => {
    expect(formatSet({ durationS: 60 }, timed)).toBe('60 s');
    expect(formatSet({ durationS: 30 }, timed)).toBe('30 s');
    expect(formatSet({ distanceKm: 5 }, cardio)).toBe('5 km');
    expect(formatSet({ distanceKm: 5, durationS: 1710 }, cardio)).toBe('5 km en 28:30');
    expect(formatSet({ durationS: 2400 }, cardio)).toBe('40 min');
    expect(formatSet({ durationS: 330 }, cardio)).toBe('5:30');
    expect(formatSet({ durationS: 540 }, cardio)).toBe('9:00');
  });
});

describe('summarizeSets', () => {
  it('agrupa series consecutivas iguales con peso', () => {
    const three = [10, 10, 10].map((reps) => ({ weightKg: 10, reps }));
    expect(summarizeSets(three, strength)).toBe('10 kg ×10 ×3');
    expect(
      summarizeSets(
        [
          { weightKg: 9, reps: 10 },
          { weightKg: 9, reps: 10 },
          { weightKg: 10, reps: 10 },
        ],
        strength,
      ),
    ).toBe('9 kg ×10 ×2 · 10 kg ×10 ×1');
    expect(summarizeSets([{ weightKg: 35 }], strength)).toBe('35 kg');
  });

  it('no agrupa series iguales que no son consecutivas', () => {
    expect(
      summarizeSets(
        [
          { weightKg: 9, reps: 10 },
          { weightKg: 10, reps: 10 },
          { weightKg: 9, reps: 10 },
        ],
        strength,
      ),
    ).toBe('9 kg ×10 ×1 · 10 kg ×10 ×1 · 9 kg ×10 ×1');
  });

  it('fuerza sin peso', () => {
    expect(
      summarizeSets(
        [
          { reps: 10, bandReps: 0 },
          { reps: 6, bandReps: 3 },
          { reps: 5, bandReps: 3 },
          { bandReps: 9 },
          { bandReps: 6 },
        ],
        strength,
      ),
    ).toBe('10 - 6 (+3) - 5 (+3) - (+9) - (+6)');
    expect(summarizeSets([{ reps: 10 }, { reps: 10 }, { reps: 10 }], strength)).toBe('×10 ×3');
    expect(summarizeSets([{ reps: 10 }, { reps: 9 }], strength)).toBe('10 - 9');
    expect(summarizeSets([{ reps: 10 }], strength)).toBe('10');
    expect(summarizeSets([{ reps: 10, bandReps: 1 }, { reps: 10, bandReps: 1 }], strength)).toBe(
      '10 (+1) - 10 (+1)',
    );
  });

  it('con tiempo, cardio y vacío', () => {
    expect(summarizeSets([{ durationS: 60 }], timed)).toBe('60 s');
    expect(summarizeSets([{ durationS: 30 }, { durationS: 40 }], timed)).toBe('30 s - 40 s');
    expect(summarizeSets([{ distanceKm: 5.5 }], cardio)).toBe('5.5 km');
    expect(summarizeSets([{ distanceKm: 5, durationS: 1710 }], cardio)).toBe(
      '5 km en 28:30 (5:42 /km)',
    );
    expect(summarizeSets([{ distanceKm: 3 }, { durationS: 1200 }], cardio)).toBe('3 km · 20 min');
    expect(summarizeSets([], strength)).toBe('');
  });
});

describe('formatChange', () => {
  it('días en absoluto', () => {
    expect(formatChange(5, 3, 'días')).toEqual({ text: '+2', direction: 'up' });
    expect(formatChange(2, 3, 'días')).toEqual({ text: '−1', direction: 'down' });
    expect(formatChange(3, 3, 'días')).toEqual({ text: '=', direction: 'same' });
  });

  it('el resto en porcentaje', () => {
    expect(formatChange(25, 20, 'kg')).toEqual({ text: '+25%', direction: 'up' });
    expect(formatChange(5, 9, 'reps')).toEqual({ text: '−44%', direction: 'down' });
    expect(formatChange(7, 7, 'km')).toEqual({ text: '=', direction: 'same' });
    expect(formatChange(3, 0, 'km')).toEqual({ text: 'nuevo', direction: 'new' });
    expect(formatChange(0, 0, 'min')).toEqual({ text: '=', direction: 'same' });
    expect(formatChange(0, 4, 'kg')).toEqual({ text: '−100%', direction: 'down' });
  });
});
