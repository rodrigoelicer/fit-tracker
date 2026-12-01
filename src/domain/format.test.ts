import { describe, expect, it } from 'vitest';

import {
  formatChange,
  formatClock,
  formatDifficulty,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatSet,
  formatWeight,
  summarizeSets,
} from './format';

/** Con mancuernas: el peso es por mancuerna. */
const strength = { kind: 'strength', usesWeight: true } as const;
/** Con el peso del cuerpo (pull ups): el peso es agregado. */
const bodyweight = { kind: 'strength', usesWeight: false } as const;
const timed = { kind: 'timed', usesWeight: false } as const;
const cardio = { kind: 'cardio', usesWeight: false } as const;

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
    expect(formatSet({ weightKg: 10, reps: 10 }, strength)).toBe('10 reps · 10 kg');
    expect(formatSet({ reps: 10 }, strength)).toBe('10 reps');
    expect(formatSet({ reps: 9, bandReps: 1 }, strength)).toBe('9 (+1) reps');
    expect(formatSet({ bandReps: 9 }, strength)).toBe('(+9) reps');
    expect(formatSet({ reps: 0, bandReps: 9 }, strength)).toBe('(+9) reps');
    expect(formatSet({ weightKg: 35 }, strength)).toBe('35 kg');
  });

  it('con tiempo y cardio', () => {
    expect(formatSet({ durationS: 60 }, timed)).toBe('60 s');
    expect(formatSet({ durationS: 30 }, timed)).toBe('30 s');
    expect(formatSet({ distanceKm: 5 }, cardio)).toBe('5 km');
    expect(formatSet({ distanceKm: 5, durationS: 1710 }, cardio)).toBe('5 km in 28:30');
    expect(formatSet({ durationS: 2400 }, cardio)).toBe('40 min');
    expect(formatSet({ durationS: 330 }, cardio)).toBe('5:30');
    expect(formatSet({ durationS: 540 }, cardio)).toBe('9:00');
  });
});

describe('summarizeSets', () => {
  it('agrupa series consecutivas iguales con peso', () => {
    const three = [10, 10, 10].map((reps) => ({ weightKg: 10, reps }));
    expect(summarizeSets(three, strength)).toBe('3 sets · 10, 10, 10 reps · 10 kg');
    expect(
      summarizeSets(
        [
          { weightKg: 9, reps: 10 },
          { weightKg: 9, reps: 10 },
          { weightKg: 10, reps: 10 },
        ],
        strength,
      ),
    ).toBe('3 sets · 10, 10, 10 reps · 9, 9, 10 kg');
    expect(summarizeSets([{ weightKg: 35 }], strength)).toBe('1 set · 35 kg');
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
    ).toBe('3 sets · 10, 10, 10 reps · 9, 10, 9 kg');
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
    ).toBe('5 sets · 10, 6 (+3), 5 (+3), (+9), (+6) reps');
    expect(summarizeSets([{ reps: 10 }, { reps: 10 }, { reps: 10 }], strength)).toBe('3 sets · 10, 10, 10 reps');
    expect(summarizeSets([{ reps: 10 }, { reps: 9 }], strength)).toBe('2 sets · 10, 9 reps');
    expect(summarizeSets([{ reps: 10 }], strength)).toBe('1 set · 10 reps');
    expect(summarizeSets([{ reps: 10, bandReps: 1 }, { reps: 10, bandReps: 1 }], strength)).toBe(
      '2 sets · 10 (+1), 10 (+1) reps',
    );
  });

  it('con tiempo, cardio y vacío', () => {
    expect(summarizeSets([{ durationS: 60 }], timed)).toBe('1 set · 60 s');
    expect(summarizeSets([{ durationS: 30 }, { durationS: 40 }], timed)).toBe('2 sets · 30 s, 40 s');
    expect(summarizeSets([{ distanceKm: 5.5 }], cardio)).toBe('5.5 km');
    expect(summarizeSets([{ distanceKm: 5, durationS: 1710 }], cardio)).toBe(
      '5 km in 28:30 (5:42 /km)',
    );
    expect(summarizeSets([{ distanceKm: 3 }, { durationS: 1200 }], cardio)).toBe('3 km · 20 min');
    expect(summarizeSets([], strength)).toBe('');
  });
});

describe('medias repeticiones', () => {
  it('10.5 se muestra tal cual, sin redondear ni rellenar con ceros', () => {
    expect(formatNumber(10.5)).toBe('10.5');
    expect(formatNumber(0.5)).toBe('0.5');
    expect(formatSet({ reps: 10.5 }, bodyweight)).toBe('10.5 reps');
    expect(formatSet({ reps: 9, bandReps: 1.5 }, bodyweight)).toBe('9 (+1.5) reps');
    expect(formatSet({ reps: 0, bandReps: 4.5 }, bodyweight)).toBe('(+4.5) reps');
    expect(formatSet({ weightKg: 10, reps: 10.5 }, strength)).toBe('10.5 reps · 10 kg');
  });

  it('se agrupan y se listan como cualquier otra repetición', () => {
    expect(summarizeSets([{ reps: 10.5 }, { reps: 10.5 }], bodyweight)).toBe('2 sets · 10.5, 10.5 reps');
    expect(summarizeSets([{ reps: 10.5 }, { reps: 9 }, { reps: 8.5 }], bodyweight)).toBe(
      '3 sets · 10.5, 9, 8.5 reps',
    );
    // 10 y 10.5 no son iguales: no se agrupan.
    expect(summarizeSets([{ reps: 10 }, { reps: 10.5 }], bodyweight)).toBe('2 sets · 10, 10.5 reps');
    expect(
      summarizeSets(
        [10.5, 10.5, 10].map((reps) => ({ weightKg: 10, reps })),
        strength,
      ),
    ).toBe('3 sets · 10.5, 10.5, 10 reps · 10 kg');
  });
});

describe('peso agregado en ejercicios con el peso del cuerpo', () => {
  it('una serie lleva "+" delante del peso; con mancuernas no', () => {
    expect(formatSet({ weightKg: 10, reps: 8 }, bodyweight)).toBe('8 reps · +10 kg');
    expect(formatSet({ weightKg: 2.5, reps: 11.5 }, bodyweight)).toBe('11.5 reps · +2.5 kg');
    expect(formatSet({ weightKg: 5, reps: 9, bandReps: 1 }, bodyweight)).toBe('9 (+1) reps · +5 kg');
    expect(formatSet({ weightKg: 10, reps: 8 }, strength)).toBe('8 reps · 10 kg');
    // 0 kg agregados es lo mismo que nada.
    expect(formatSet({ weightKg: 0, reps: 8 }, bodyweight)).toBe('8 reps');
    expect(formatSet({ weightKg: null, reps: 8 }, bodyweight)).toBe('8 reps');
  });

  it('con tiempo: plancha con peso', () => {
    expect(formatSet({ weightKg: 10, durationS: 60 }, timed)).toBe('60 s · +10 kg');
    expect(formatSet({ durationS: 60 }, timed)).toBe('60 s');
    expect(formatSet({ weightKg: 10 }, timed)).toBe('+10 kg');
  });

  it('el resumen lista las repeticiones distintas bajo un mismo peso', () => {
    expect(
      summarizeSets(
        [
          { weightKg: 10, reps: 11.5 },
          { weightKg: 10, reps: 8 },
          { weightKg: 10, reps: 8 },
          { weightKg: 10, reps: 5 },
        ],
        bodyweight,
      ),
    ).toBe('4 sets · 11.5, 8, 8, 5 reps · +10 kg');
    const three = [10, 10, 10].map((reps) => ({ weightKg: 10, reps }));
    expect(summarizeSets(three, bodyweight)).toBe('3 sets · 10, 10, 10 reps · +10 kg');
    expect(summarizeSets(three, strength)).toBe('3 sets · 10, 10, 10 reps · 10 kg');
  });

  it('series con y sin peso en la misma sesión', () => {
    expect(
      summarizeSets(
        [{ reps: 12 }, { weightKg: 10, reps: 8 }, { weightKg: 10, reps: 8 }, { weightKg: 0, reps: 10 }],
        bodyweight,
      ),
    ).toBe('4 sets · 12, 8, 8, 10 reps · 0, +10, +10, 0 kg');
    // Sin peso real (0 kg) se resume como siempre.
    expect(summarizeSets([{ weightKg: 0, reps: 10 }, { reps: 10 }], bodyweight)).toBe('2 sets · 10, 10 reps');
  });

  it('con tiempo se separa con "·" para no confundir "-" con el "+"', () => {
    expect(
      summarizeSets([{ weightKg: 10, durationS: 60 }, { weightKg: 10, durationS: 45 }, { durationS: 30 }], timed),
    ).toBe('3 sets · 60 s, 45 s, 30 s · +10, +10, 0 kg');
    expect(summarizeSets([{ durationS: 30 }, { durationS: 40 }], timed)).toBe('2 sets · 30 s, 40 s');
  });
});

describe('formatDifficulty', () => {
  it('muestra la dificultad con sus decimales', () => {
    expect(formatDifficulty(8.5)).toBe('Difficulty 8.5');
    expect(formatDifficulty(9)).toBe('Difficulty 9');
    expect(formatDifficulty(10)).toBe('Difficulty 10');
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
    expect(formatChange(3, 0, 'km')).toEqual({ text: 'new', direction: 'new' });
    expect(formatChange(0, 0, 'min')).toEqual({ text: '=', direction: 'same' });
    expect(formatChange(0, 4, 'kg')).toEqual({ text: '−100%', direction: 'down' });
  });
});
