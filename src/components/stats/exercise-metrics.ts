import type { BarSegment } from '@/components/charts/bar-chart';
import type { ExerciseSessionPoint } from '@/db/stats';
import type { Exercise } from '@/db/types';
import {
  formatClock,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatWeight,
} from '@/domain/format';

/** Una sesión con el valor que la métrica dibuja. */
export interface MetricItem {
  point: ExerciseSessionPoint;
  value: number;
}

export interface Metric {
  key: string;
  label: string;
  kind: 'line' | 'bar';
  items: MetricItem[];
  /** Marca del eje Y (con unidad). */
  formatAxis: (value: number) => string;
  /** Valor de una sesión en el detalle bajo el gráfico. */
  formatValue: (point: ExerciseSessionPoint) => string;
  /** Segmentos de la barra apilada; sin esto cada barra es un solo segmento. */
  stacked?: boolean;
  caption?: string;
}

/** Las métricas que se pueden graficar para este ejercicio, en el orden del selector. */
export function buildMetrics(exercise: Exercise, series: readonly ExerciseSessionPoint[]): Metric[] {
  const pick = (get: (p: ExerciseSessionPoint) => number | null): MetricItem[] =>
    series.flatMap((point) => {
      const value = get(point);
      return value === null ? [] : [{ point, value }];
    });

  if (exercise.kind === 'strength' && exercise.usesWeight) {
    return [
      {
        key: 'weight',
        label: 'Max weight',
        kind: 'line',
        items: pick((p) => p.topWeightKg),
        formatAxis: formatWeight,
        formatValue: (p) => formatWeight(p.topWeightKg ?? 0),
      },
      {
        key: 'volume',
        label: 'Volume',
        kind: 'bar',
        items: pick((p) => (p.topWeightKg === null ? null : p.volumeKg)),
        formatAxis: formatWeight,
        formatValue: (p) => formatWeight(p.volumeKg),
      },
    ];
  }
  if (exercise.kind === 'strength') {
    const stacked = exercise.usesBand || series.some((p) => p.bandReps > 0);
    return [
      {
        key: 'reps',
        label: 'Reps',
        kind: 'bar',
        stacked,
        items: pick((p) => p.reps + p.bandReps),
        formatAxis: formatNumber,
        formatValue: (p) =>
          stacked
            ? `${formatNumber(p.reps)} unassisted · ${formatNumber(p.bandReps)} with band`
            : `${formatNumber(p.reps)} reps`,
      },
    ];
  }
  if (exercise.kind === 'timed') {
    return [
      {
        key: 'time',
        label: 'Best time',
        kind: 'line',
        items: pick((p) => p.bestDurationS),
        formatAxis: (v) => `${formatNumber(v)} s`,
        formatValue: (p) => formatDuration(p.bestDurationS ?? 0),
      },
    ];
  }
  const pace = pick((p) => p.paceSPerKm);
  const metrics: Metric[] = [
    {
      key: 'distance',
      label: 'Distance',
      kind: 'bar',
      items: pick((p) => (p.distanceKm > 0 ? p.distanceKm : null)),
      formatAxis: formatDistance,
      formatValue: (p) => formatDistance(p.distanceKm),
    },
  ];
  if (pace.length >= 2) {
    metrics.push({
      key: 'pace',
      label: 'Pace',
      kind: 'line',
      items: pace,
      formatAxis: (v) => `${formatClock(v)}`,
      formatValue: (p) => formatPace(p.paceSPerKm ?? 0),
      caption: 'Pace in min/km: lower is better.',
    });
  }
  return metrics;
}

/**
 * Segmentos de una barra: las reps sin ayuda abajo, en el color del acento, y las reps con banda
 * encima, en un tono más claro y sólido del mismo color (se lee como una sola barra de dos tonos).
 */
export function repSegments(
  point: ExerciseSessionPoint,
  colors: { accent: string; accentTint: string },
  stacked: boolean,
): BarSegment[] {
  if (!stacked) return [{ value: point.reps, fill: colors.accent }];
  return [
    { value: point.reps, fill: colors.accent },
    { value: point.bandReps, fill: colors.accentTint },
  ];
}

/** Las sesiones recientes en palabras. */
export function describeSession(exercise: Exercise, p: ExerciseSessionPoint): string {
  if (exercise.kind === 'timed') return formatDuration(p.bestDurationS ?? 0);
  if (exercise.kind === 'cardio') {
    if (p.distanceKm <= 0) return formatDuration(p.totalDurationS);
    return p.paceSPerKm === null
      ? formatDistance(p.distanceKm)
      : `${formatDistance(p.distanceKm)} · ${formatPace(p.paceSPerKm)}`;
  }
  if (exercise.usesWeight && p.topWeightKg !== null) {
    return `${formatWeight(p.topWeightKg)} max · ${formatWeight(p.volumeKg)} volume`;
  }
  const reps =
    p.bandReps > 0
      ? `${formatNumber(p.reps)} reps + ${formatNumber(p.bandReps)} with band`
      : `${formatNumber(p.reps)} reps`;
  // Peso del cuerpo con lastre: se sigue contando en reps y el peso agregado solo se menciona.
  return p.topWeightKg !== null && p.topWeightKg > 0
    ? `${reps} · +${formatWeight(p.topWeightKg)} max`
    : reps;
}
