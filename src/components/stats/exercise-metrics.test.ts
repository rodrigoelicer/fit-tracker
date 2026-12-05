import { describe, expect, it } from 'vitest';

import type { ExerciseSessionPoint } from '@/db/stats';
import type { Exercise } from '@/db/types';

import { buildMetrics, describeSession, repSegments } from './exercise-metrics';

const pullUps: Exercise = {
  id: 1,
  name: 'Pull ups',
  kind: 'strength',
  category: 'calistenia',
  usesWeight: false,
  usesBand: true,
  restSeconds: 240,
};

function point(values: Partial<ExerciseSessionPoint>): ExerciseSessionPoint {
  return {
    workoutId: 1,
    date: '2026-11-01',
    label: null,
    sets: 3,
    topWeightKg: null,
    volumeKg: 0,
    reps: 0,
    bandReps: 0,
    bestReps: null,
    bestDurationS: null,
    totalDurationS: 0,
    distanceKm: 0,
    paceSPerKm: null,
    ...values,
  };
}

describe('pull ups con peso agregado y medias reps', () => {
  const plain = point({ workoutId: 1, reps: 30, bestReps: 10 });
  const weighted = point({ workoutId: 2, reps: 24.5, bandReps: 1.5, bestReps: 8.5, topWeightKg: 10, volumeKg: 245 });

  it('el gráfico sigue siendo de repeticiones, con las medias incluidas', () => {
    const metrics = buildMetrics(pullUps, [plain, weighted]);
    expect(metrics.map((m) => m.key)).toEqual(['reps']);
    expect(metrics[0].items.map((i) => i.value)).toEqual([30, 26]);
    expect(metrics[0].formatValue(weighted)).toBe('24.5 unassisted · 1.5 with band');
    const colors = { accent: 'a', accentTint: 'b' };
    expect(repSegments(weighted, colors, true)).toEqual([
      { value: 24.5, fill: 'a' },
      { value: 1.5, fill: 'b' },
    ]);
  });

  it('la sesión reciente menciona el peso agregado sin cambiar las reps', () => {
    expect(describeSession(pullUps, plain)).toBe('30 reps');
    expect(describeSession(pullUps, weighted)).toBe('24.5 reps + 1.5 with band · +10 kg max');
    expect(describeSession(pullUps, point({ reps: 10.5, topWeightKg: 0 }))).toBe('10.5 reps');
  });

  it('con mancuernas todo sigue igual', () => {
    const biceps: Exercise = { ...pullUps, name: 'Dumbbell curl', category: 'fuerza', usesWeight: true, usesBand: false };
    const p = point({ reps: 30, topWeightKg: 10, volumeKg: 300 });
    expect(buildMetrics(biceps, [p]).map((m) => m.key)).toEqual(['weight', 'volume']);
    expect(describeSession(biceps, p)).toBe('10 kg max · 300 kg volume');
  });
});
