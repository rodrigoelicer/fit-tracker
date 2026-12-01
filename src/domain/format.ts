/** Formato de texto para mostrar números, series y cambios. Decimales con punto. */
import type { Exercise, SetValues } from '@/db/types';

/**
 * Lo que hace falta saber del ejercicio para mostrar sus series. Sin `usesWeight` (peso del
 * cuerpo), el peso de una serie es peso agregado y se muestra con "+": "+10 kg × 8".
 */
export type SetFormatExercise = Pick<Exercise, 'kind' | 'usesWeight'>;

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

/**
 * Peso de una serie: "10 kg" por mancuerna, o "+10 kg" agregado al peso del cuerpo. null si no
 * lleva; en el peso del cuerpo 0 kg agregados es lo mismo que nada.
 */
function weightText(set: SetValues, exercise: SetFormatExercise): string | null {
  if (!has(set.weightKg)) return null;
  if (exercise.usesWeight) return formatWeight(set.weightKg);
  return set.weightKg > 0 ? `+${formatWeight(set.weightKg)}` : null;
}

/** Repeticiones de una serie de fuerza (pueden ser medias, 10.5): "10", "9 (+1)", "(+9)" o "". */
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

export function formatSet(set: SetValues, exercise: SetFormatExercise): string {
  if (exercise.kind === 'timed') {
    const duration = has(set.durationS) ? formatDuration(set.durationS) : '';
    const weight = weightText(set, exercise);
    if (weight === null) return duration;
    return duration ? `${weight} × ${duration}` : weight;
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
  const weight = weightText(set, exercise);
  if (weight !== null) return reps ? `${weight} × ${reps}` : weight;
  return reps;
}

/** Resumen de las series hechas de un ejercicio en una sesión, en la notación del usuario. */
export function summarizeSets(sets: SetValues[], exercise: SetFormatExercise): string {
  if (sets.length === 0) return '';
  const anyWeight = sets.some((set) => weightText(set, exercise) !== null);

  if (exercise.kind === 'timed') {
    // Con peso, " - " se confundiría con el "+" del peso agregado: "60 s - +5 kg × 30 s".
    return sets
      .map((set) => formatSet(set, exercise))
      .filter(Boolean)
      .join(anyWeight ? ' · ' : ' - ');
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

  if (anyWeight) {
    // Se agrupan las series consecutivas con el mismo peso. Si además repiten las repeticiones se
    // cuentan ("10 kg ×10 ×3"); si no, se listan ("+10 kg × 11.5 - 8 - 5.5").
    const groups: { weight: string | null; reps: string[] }[] = [];
    for (const set of sets) {
      const weight = weightText(set, exercise);
      const last = groups[groups.length - 1];
      if (last && last.weight === weight) {
        last.reps.push(repsText(set));
      } else {
        groups.push({ weight, reps: [repsText(set)] });
      }
    }
    return groups
      .map((group) => {
        const weight = group.weight ?? '';
        const reps = group.reps.filter(Boolean);
        if (reps.length === 0) return weight;
        const equal = reps.length === group.reps.length && reps.every((r) => r === reps[0]);
        const body = equal ? `×${reps[0]} ×${reps.length}` : `× ${reps.join(' - ')}`;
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

/** Dificultad percibida de un ejercicio en una sesión: "Dificultad 8.5". */
export function formatDifficulty(difficulty: number): string {
  return `Dificultad ${formatNumber(difficulty)}`;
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
