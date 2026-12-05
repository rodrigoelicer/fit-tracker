/**
 * Lo que dibuja el gráfico de un ejercicio: una barra (o un punto) por sesión o, en los gráficos de
 * barras de periodos largos, una por semana o por mes. Con más de 100 sesiones en el ancho del
 * teléfono las barras quedaban de 2 píxeles y se tapaban entre ellas. Sin React.
 */
import { mondayOf } from '@/db/consistency';
import type { ExerciseSessionPoint } from '@/db/stats';
import { addDays, formatDayWithYear, formatMonthYear } from '@/domain/dates';

import type { ChartRange } from './chart-range';
import type { MetricItem } from './exercise-metrics';

export type Grouping = 'session' | 'week' | 'month';

export interface ChartEntry {
  /** Identifica lo elegido aunque cambie la métrica o el periodo ("w12", "2026-11-02", "2026-11"). */
  key: string;
  /** Dónde va en el eje: la fecha de la sesión, o la mitad de la semana o del mes. */
  date: string;
  value: number;
  /** La sesión, o un promedio de las sesiones del grupo (para los segmentos y el detalle). */
  point: ExerciseSessionPoint;
  sessions: number;
  /** Encabezado del detalle: la fecha, "Week of Mon 2 Nov 2026" o "November 2026". */
  title: string;
}

/** Barras por sesión en 3 meses, por semana en 1 año y por mes en todo el historial. */
export function groupingFor(range: ChartRange, kind: 'line' | 'bar'): Grouping {
  if (kind === 'line' || range === '3m') return 'session';
  return range === '1y' ? 'week' : 'month';
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: readonly number[]) =>
  values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;

/** El promedio por sesión de un grupo, con la forma de una sesión para dibujarlo y describirlo. */
function averagePoint(points: readonly ExerciseSessionPoint[], date: string): ExerciseSessionPoint {
  const avg = (get: (p: ExerciseSessionPoint) => number) => round1(mean(points.map(get)));
  const best = (get: (p: ExerciseSessionPoint) => number | null) => {
    const values = points.map(get).filter((v): v is number => v !== null);
    return values.length > 0 ? Math.max(...values) : null;
  };
  const paces = points.map((p) => p.paceSPerKm).filter((v): v is number => v !== null);
  const last = points[points.length - 1];
  return {
    workoutId: last.workoutId,
    date,
    label: null,
    sets: avg((p) => p.sets),
    topWeightKg: best((p) => p.topWeightKg),
    volumeKg: avg((p) => p.volumeKg),
    reps: avg((p) => p.reps),
    bandReps: avg((p) => p.bandReps),
    bestReps: best((p) => p.bestReps),
    bestDurationS: best((p) => p.bestDurationS),
    totalDurationS: avg((p) => p.totalDurationS),
    distanceKm: avg((p) => p.distanceKm),
    paceSPerKm: paces.length > 0 ? round1(mean(paces)) : null,
  };
}

/** Las entradas del gráfico, en orden de fecha. `items` viene ordenado de la sesión más antigua a la más nueva. */
export function groupItems(items: readonly MetricItem[], grouping: Grouping): ChartEntry[] {
  if (grouping === 'session') {
    return items.map((item) => ({
      key: `w${item.point.workoutId}`,
      date: item.point.date,
      value: item.value,
      point: item.point,
      sessions: 1,
      title: formatDayWithYear(item.point.date),
    }));
  }
  const groups = new Map<string, MetricItem[]>();
  for (const item of items) {
    const key = grouping === 'week' ? mondayOf(item.point.date) : item.point.date.slice(0, 7);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups].map(([key, list]) => {
    const date = grouping === 'week' ? addDays(key, 3) : `${key}-15`;
    return {
      key,
      date,
      value: round1(mean(list.map((item) => item.value))),
      point: averagePoint(
        list.map((item) => item.point),
        date,
      ),
      sessions: list.length,
      title: grouping === 'week' ? `Week of ${formatDayWithYear(key)}` : formatMonthYear(`${key}-01`),
    };
  });
}
