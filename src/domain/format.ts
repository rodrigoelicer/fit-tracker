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

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Agrega la unidad a un valor: "10 reps", "1 rep", "9 (+1) reps". Sin unidad lo deja igual. */
function withUnit(text: string, unit: string): string {
  if (!unit) return text;
  return `${text} ${text === '1' ? unit.replace(/s$/, '') : unit}`;
}

/** Duración de una serie por tiempo, o '' si no tiene. */
function durationText(set: SetValues): string {
  return has(set.durationS) ? formatDuration(set.durationS) : '';
}

/**
 * Una serie sola, con cada número acompañado de su unidad: "10 reps · 10 kg", "9 (+1) reps",
 * "60 s · +10 kg" (peso agregado), "5 km in 28:30".
 */
export function formatSet(set: SetValues, exercise: SetFormatExercise): string {
  if (exercise.kind === 'cardio') {
    const distance = has(set.distanceKm) && set.distanceKm > 0 ? set.distanceKm : null;
    const duration = has(set.durationS) && set.durationS > 0 ? set.durationS : null;
    if (distance !== null && duration !== null) {
      return `${formatDistance(distance)} in ${formatClock(duration)}`;
    }
    if (distance !== null) return formatDistance(distance);
    if (duration !== null) return cardioDuration(duration);
    return '';
  }
  const timed = exercise.kind === 'timed';
  const value = timed ? durationText(set) : repsText(set);
  const body = value ? withUnit(value, timed ? '' : 'reps') : '';
  return [body, weightText(set, exercise)].filter(Boolean).join(' · ');
}

/**
 * Peso de varias series: "10 kg" o "+10 kg" si todas llevan el mismo, y una lista por serie si
 * cambia ("32, 36, 36, 41 kg"; 0 es una serie sin peso). null si ninguna lleva peso.
 */
function weightList(sets: SetValues[], exercise: SetFormatExercise): string | null {
  const texts = sets.map((set) => weightText(set, exercise));
  if (texts.every((text) => text === null)) return null;
  if (texts.every((text) => text === texts[0])) return texts[0];
  const sign = exercise.usesWeight ? '' : '+';
  const perSet = sets.map((set, index) =>
    texts[index] === null ? '0' : `${sign}${formatNumber(set.weightKg as number)}`,
  );
  return `${perSet.join(', ')} kg`;
}

/**
 * Resumen de las series de un ejercicio en una línea, siempre con la misma forma: cuántas series,
 * lo que se hizo en cada una y el peso. "3 sets · 10, 10, 10 reps · 10 kg", "3 sets · 10, 9 (+1),
 * 7 reps", "2 sets · 60 s, 60 s · +10 kg", "5 sets · 10, 10, 10, 8, 8 reps · 32, 36, 36, 41, 41 kg".
 * Las series y las repeticiones llevan su nombre para que no se confundan. Cardio: una entrada por
 * serie, con el ritmo.
 */
export function summarizeSets(sets: SetValues[], exercise: SetFormatExercise): string {
  if (sets.length === 0) return '';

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

  const timed = exercise.kind === 'timed';
  const values = sets.map(timed ? durationText : repsText).filter(Boolean);
  const count = plural(sets.length, 'set', 'sets');
  const done =
    values.length === 0
      ? ''
      : timed
        ? values.join(', ')
        : values.length === 1
          ? withUnit(values[0], 'reps')
          : `${values.join(', ')} reps`;
  return [count, done, weightList(sets, exercise)].filter(Boolean).join(' · ');
}

/** Dificultad percibida de un ejercicio en una sesión: "Difficulty 8.5". */
export function formatDifficulty(difficulty: number): string {
  return `Difficulty ${formatNumber(difficulty)}`;
}

export type ChangeDirection = 'up' | 'down' | 'same' | 'new';

/** Cambio entre dos valores: días en absoluto, el resto en porcentaje entero. */
export function formatChange(
  current: number,
  previous: number,
  unit: string,
): { text: string; direction: ChangeDirection } {
  if (previous === 0 && current > 0) return { text: 'new', direction: 'new' };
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
