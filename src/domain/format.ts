/** Formato de texto para mostrar números, series y cambios. Decimales con punto. */
import type { Exercise, SetValues } from '@/db/types';

type KindOnly = Pick<Exercise, 'kind'>;

const MINUS = '−';

/** Hasta 2 decimales, sin ceros al final: 10 → "10", 11.5 → "11.5". */
export function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
}

export function formatWeight(kg: number): string {
  return `${formatNumber(kg)} kg`;
}

export function formatDistance(km: number): string {
  return `${formatNumber(km)} km`;
}

/** Siempre m:ss, o h:mm:ss desde 1 hora. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h >= 1) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

/**
 * Hasta dos minutos se muestra en segundos, como lo anota el usuario ("60 s" en un dead hang);
 * desde ahí, como reloj ("2:30").
 */
export function formatDuration(seconds: number): string {
  if (seconds < 120) return `${formatNumber(seconds)} s`;
  return formatClock(seconds);
}

export function formatPace(secondsPerKm: number): string {
  return `${formatClock(secondsPerKm)} /km`;
}

function has(value: number | null | undefined): value is number {
  return value !== null && value !== undefined;
}

/** Repeticiones de una serie de fuerza: "10", "9 (+1)", "(+9)" o "" si no hay. */
function repsText(set: SetValues): string {
  const reps = has(set.reps) && !(set.reps === 0 && (set.bandReps ?? 0) > 0) ? set.reps : null;
  const band = has(set.bandReps) && set.bandReps > 0 ? set.bandReps : null;
  if (reps !== null && band !== null) return `${formatNumber(reps)} (+${formatNumber(band)})`;
  if (reps !== null) return formatNumber(reps);
  if (band !== null) return `(+${formatNumber(band)})`;
  return '';
}

function cardioDuration(seconds: number): string {
  if (seconds >= 600 && seconds % 60 === 0) return `${seconds / 60} min`;
  return formatClock(seconds);
}

export function formatSet(set: SetValues, exercise: KindOnly): string {
  if (exercise.kind === 'timed') {
    return has(set.durationS) ? formatDuration(set.durationS) : '';
  }
  if (exercise.kind === 'cardio') {
    const distance = has(set.distanceKm) && set.distanceKm > 0 ? set.distanceKm : null;
    const duration = has(set.durationS) && set.durationS > 0 ? set.durationS : null;
    if (distance !== null && duration !== null) {
      return `${formatDistance(distance)} en ${formatClock(duration)}`;
    }
    if (distance !== null) return formatDistance(distance);
    if (duration !== null) return cardioDuration(duration);
    return '';
  }
  const reps = repsText(set);
  if (has(set.weightKg)) {
    return reps ? `${formatWeight(set.weightKg)} × ${reps}` : formatWeight(set.weightKg);
  }
  return reps;
}

/** Resumen de las series hechas de un ejercicio en una sesión, en la notación del usuario. */
export function summarizeSets(sets: SetValues[], exercise: KindOnly): string {
  if (sets.length === 0) return '';

  if (exercise.kind === 'timed') {
    return sets
      .map((set) => formatSet(set, exercise))
      .filter(Boolean)
      .join(' - ');
  }

  if (exercise.kind === 'cardio') {
    return sets
      .map((set) => {
        const text = formatSet(set, exercise);
        const distance = set.distanceKm ?? 0;
        const duration = set.durationS ?? 0;
        if (text && distance > 0 && duration > 0) {
          return `${text} (${formatPace(duration / distance)})`;
        }
        return text;
      })
      .filter(Boolean)
      .join(' · ');
  }

  const anyWeight = sets.some((set) => has(set.weightKg));
  if (anyWeight) {
    const groups: { weight: number | null; reps: string; count: number }[] = [];
    for (const set of sets) {
      const weight = has(set.weightKg) ? set.weightKg : null;
      const reps = repsText(set);
      const last = groups[groups.length - 1];
      if (last && last.weight === weight && last.reps === reps) {
        last.count += 1;
      } else {
        groups.push({ weight, reps, count: 1 });
      }
    }
    return groups
      .map((group) => {
        const weight = group.weight === null ? '' : formatWeight(group.weight);
        if (!group.reps) return weight;
        const body = `×${group.reps} ×${group.count}`;
        return weight ? `${weight} ${body}` : body;
      })
      .filter(Boolean)
      .join(' · ');
  }

  const noBand = sets.every((set) => !has(set.bandReps) || set.bandReps === 0);
  const allEqual = sets.every((set) => set.reps === sets[0].reps);
  if (noBand && allEqual && sets.length >= 2 && has(sets[0].reps)) {
    return `×${formatNumber(sets[0].reps)} ×${sets.length}`;
  }
  return sets
    .map(repsText)
    .filter(Boolean)
    .join(' - ');
}

export type ChangeDirection = 'up' | 'down' | 'same' | 'new';

/** Cambio entre dos valores: días en absoluto, el resto en porcentaje entero. */
export function formatChange(
  current: number,
  previous: number,
  unit: string,
): { text: string; direction: ChangeDirection } {
  if (previous === 0 && current > 0) return { text: 'nuevo', direction: 'new' };
  if (current === previous) return { text: '=', direction: 'same' };
  const direction = current > previous ? 'up' : 'down';
  if (unit === 'días') {
    const diff = current - previous;
    return { text: `${diff > 0 ? '+' : MINUS}${formatNumber(Math.abs(diff))}`, direction };
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return { text: '=', direction: 'same' };
  return { text: `${percent > 0 ? '+' : MINUS}${Math.abs(percent)}%`, direction };
}
