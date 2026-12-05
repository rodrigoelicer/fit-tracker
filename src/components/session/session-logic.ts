/** Cálculos puros sobre la sesión en curso: series planificadas, foco y siguiente serie. */
import { beatenMetric, recordMetricsFor, type ExerciseBests, type RecordMetric } from '@/db/records';
import type {
  Exercise,
  ExerciseKind,
  SetRow,
  SetValues,
  Workout,
  WorkoutDetail,
  WorkoutExerciseDetail,
} from '@/db/types';
import { formatDayShort } from '@/domain/dates';
import { formatClock, summarizeSets } from '@/domain/format';

export interface PlannedRef {
  entry: WorkoutExerciseDetail;
  set: SetRow;
  /** Posición del ejercicio en la sesión (desde 0). */
  entryIndex: number;
  /** Posición de la serie dentro del ejercicio (desde 0). */
  setIndex: number;
}

/** Series planificadas (no hechas), en el orden de la pantalla. */
export function plannedSets(workout: WorkoutDetail): PlannedRef[] {
  const result: PlannedRef[] = [];
  workout.exercises.forEach((entry, entryIndex) => {
    entry.sets.forEach((set, setIndex) => {
      if (!set.done) result.push({ entry, set, entryIndex, setIndex });
    });
  });
  return result;
}

/**
 * La serie que sigue después de confirmar `current`: primero las siguientes del mismo ejercicio,
 * luego las anteriores del mismo ejercicio, luego los ejercicios de más abajo y al final los de arriba.
 */
export function nextPlanned(workout: WorkoutDetail, current: SetRow): PlannedRef | null {
  const all = plannedSets(workout);
  const self = all.find((ref) => ref.set.id === current.id);
  if (!self) return all[0] ?? null;
  const rank = (ref: PlannedRef): number => {
    if (ref.entryIndex === self.entryIndex) return ref.setIndex > self.setIndex ? 0 : 1;
    return ref.entryIndex > self.entryIndex ? 2 : 3;
  };
  let best: PlannedRef | null = null;
  for (const ref of all) {
    if (ref.set.id === current.id) continue;
    if (!best || rank(ref) < rank(best)) best = ref;
  }
  return best;
}

/**
 * Ejercicios con el peso del cuerpo (pull ups, plank) en que una serie puede llevar peso agregado,
 * opcional. El editor lo ofrece cerrado, detrás de "Agregar peso".
 */
export function allowsAddedWeight(exercise: Pick<Exercise, 'kind' | 'usesWeight'>): boolean {
  return exercise.kind !== 'cardio' && !exercise.usesWeight;
}

/**
 * Si cambió el peso respecto de lo planificado, las demás series planificadas del ejercicio que
 * seguían con el peso viejo pasan al nuevo. Las que venían con otro peso se respetan. En el peso
 * del cuerpo solo se arrastra el cambio de un peso agregado que ya venía planificado: agregarle
 * peso a una serie no se lo agrega a las demás.
 */
export function setsToRetarget(
  entry: WorkoutExerciseDetail,
  current: SetRow,
  values: SetValues,
): SetRow[] {
  const { exercise } = entry;
  const weighted = exercise.kind === 'strength' && exercise.usesWeight;
  const added = allowsAddedWeight(exercise) && current.weightKg !== null;
  if (!weighted && !added) return [];
  const newWeight = values.weightKg ?? null;
  if (newWeight === null || newWeight === current.weightKg) return [];
  return entry.sets.filter(
    (set) => !set.done && set.id !== current.id && set.weightKg === current.weightKg,
  );
}

export interface PlannedUpdate {
  setId: number;
  values: SetValues;
}

/**
 * Cambios a las series planificadas al confirmar `current` con `values`. Al darla por hecha, la
 * siguiente del mismo ejercicio (la que abre el editor después, según `nextPlanned`) parte con los
 * mismos valores: peso, reps, reps con banda, tiempo y distancia; se pueden cambiar antes de
 * confirmarla. Las demás series que seguían con el peso viejo pasan al nuevo (`setsToRetarget`).
 * Si lo que sigue es de otro ejercicio, o se está corrigiendo una serie ya hecha, no se copia nada.
 */
export function plannedUpdatesOnConfirm(
  workout: WorkoutDetail,
  entry: WorkoutExerciseDetail,
  current: SetRow,
  values: SetValues,
): PlannedUpdate[] {
  const next = current.done ? null : nextPlanned(workout, current);
  const carry = next && next.entry.id === entry.id ? next.set : null;
  const updates: PlannedUpdate[] = [];
  if (carry) {
    updates.push({
      setId: carry.id,
      values: {
        weightKg: values.weightKg ?? null,
        reps: values.reps ?? null,
        bandReps: values.bandReps ?? null,
        durationS: values.durationS ?? null,
        distanceKm: values.distanceKm ?? null,
      },
    });
  }
  for (const other of setsToRetarget(entry, current, values)) {
    if (other.id === carry?.id) continue;
    updates.push({ setId: other.id, values: { weightKg: values.weightKg ?? null } });
  }
  return updates;
}

/** Las repeticiones escritas a mano se guardan enteras o con media: 10.5 queda, 10.3 pasa a 10.5. */
export function toHalfReps(value: number): number {
  return Math.round(value * 2) / 2;
}

/**
 * Los valores que se guardan al confirmar el editor. Un peso agregado vacío o de 0 kg es lo mismo
 * que no llevar peso: se guarda null.
 */
export function valuesToSave(
  exercise: Pick<Exercise, 'kind' | 'usesWeight'>,
  values: SetValues,
): SetValues {
  if (!allowsAddedWeight(exercise)) return values;
  const weight = values.weightKg ?? null;
  return { ...values, weightKg: weight !== null && weight > 0 ? weight : null };
}

/** Si la serie tiene lo mínimo para darla por hecha. */
export function canComplete(kind: ExerciseKind, values: SetValues): boolean {
  if (kind === 'timed') return (values.durationS ?? 0) > 0;
  if (kind === 'cardio') return (values.distanceKm ?? 0) > 0 || (values.durationS ?? 0) > 0;
  return values.reps != null || values.bandReps != null;
}

/** Clave que cambia cuando cambian los valores planificados, para reiniciar el borrador del editor. */
export function setKey(set: SetRow): string {
  return [set.id, set.weightKg, set.reps, set.bandReps, set.durationS, set.distanceKm].join(':');
}

export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

// ---------------------------------------------------------------------------
// Foco

export function findSet(workout: WorkoutDetail, setId: number | null): SetRow | null {
  if (setId === null) return null;
  for (const entry of workout.exercises) {
    const set = entry.sets.find((candidate) => candidate.id === setId);
    if (set) return set;
  }
  return null;
}

/** Qué serie se quiere con el editor abierto. Es estado de la pantalla; nada de esto va a la base. */
export interface FocusRequest {
  /** La serie elegida: planificada, o hecha si se reabrió para corregirla. null = la primera planificada. */
  setId: number | null;
  /**
   * Versión de los datos que ya refleja la escritura que creó o cambió `setId`. Mientras lo que se
   * muestra sea más viejo, el foco queda pendiente.
   */
  minVersion: number;
  /** El editor que estaba abierto al pedir el foco: se sigue mostrando, ocupado, mientras está pendiente. */
  holdId: number | null;
  /** Al corregir una serie hecha: la planificada a la que se vuelve al cerrar ese editor. */
  returnTo: number | null;
}

export const INITIAL_FOCUS: FocusRequest = { setId: null, minVersion: -1, holdId: null, returnTo: null };

export interface ResolvedFocus {
  /** La serie con el editor abierto, o null si no queda ninguna. */
  set: SetRow | null;
  /** true mientras los datos no reflejan la última escritura: el editor se muestra ocupado. */
  pending: boolean;
}

/**
 * El editor que se muestra. Mientras los datos (`dataVersion`) no alcanzan a la escritura que movió
 * el foco, se mantiene el editor anterior: así no salta a otro ejercicio ni se abre el siguiente con
 * valores viejos. Con los datos al día, si la serie pedida ya no existe, pasa a la primera planificada.
 */
export function resolveFocus(
  workout: WorkoutDetail,
  request: FocusRequest,
  dataVersion: number,
): ResolvedFocus {
  if (dataVersion < request.minVersion) {
    return { set: findSet(workout, request.holdId), pending: true };
  }
  const wanted = findSet(workout, request.setId);
  if (wanted) return { set: wanted, pending: false };
  return { set: plannedSets(workout)[0]?.set ?? null, pending: false };
}

/** Dónde queda el editor después de quitar una serie. */
export interface FocusAfterRemoving {
  setId: number | null;
  returnTo: number | null;
}

/**
 * Dónde queda el editor después de quitar `removed`. Si era la serie del editor, pasa a la siguiente
 * pendiente o, si se corregía una hecha, a la que estaba en curso (`returnTo`). Si se quitó otra fila
 * (manteniéndola presionada), el editor se queda donde está, con lo que llevaba escrito; solo si la
 * quitada era la serie a la que se volvía, se vuelve a la que le sigue.
 */
export function focusAfterRemoving(
  workout: WorkoutDetail,
  removed: SetRow,
  editorSetId: number | null,
  returnTo: number | null,
): FocusAfterRemoving {
  const following = () => nextPlanned(workout, removed)?.set.id ?? null;
  if (removed.id === editorSetId) {
    return { setId: removed.done ? returnTo : following(), returnTo: null };
  }
  return { setId: editorSetId, returnTo: returnTo === removed.id ? following() : returnTo };
}

export interface Span {
  top: number;
  bottom: number;
}

/**
 * Desplazamiento del scroll para que `target` (en coordenadas del contenido) se vea entero en una
 * ventana de alto `viewport` que hoy empieza en `offset`. null si ya se ve. Si no cabe, se prioriza
 * el final del editor, donde está "Hecho".
 */
export function revealOffset(
  target: Span,
  offset: number,
  viewport: number,
  margin: number,
): number | null {
  if (viewport <= 0) return null;
  if (target.top >= offset && target.bottom <= offset + viewport) return null;
  const top = target.top - margin;
  const bottom = target.bottom + margin;
  if (bottom - top > viewport || bottom > offset + viewport) return Math.max(0, bottom - viewport);
  return Math.max(0, top);
}

// ---------------------------------------------------------------------------
// Récords en vivo

function positive(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && value > 0 ? value : null;
}

function metricValue(metric: RecordMetric, set: SetValues): number | null {
  switch (metric) {
    case 'weight':
      return positive(set.weightKg);
    case 'reps':
      return positive(set.reps);
    case 'duration':
      return positive(set.durationS);
    case 'distance':
      return positive(set.distanceKm);
    case 'pace': {
      const distance = positive(set.distanceKm);
      const duration = positive(set.durationS);
      return distance !== null && duration !== null ? duration / distance : null;
    }
  }
}

const NO_BESTS: ExerciseBests = { weight: null, reps: null, duration: null, distance: null, pace: null };

/**
 * Series hechas que llevan la marca de récord, por id. Por cada métrica se marca solo la primera
 * serie que alcanza el mejor valor de esta sesión, y solo si supera al mejor anterior
 * (`beatenMetric`). Una serie lleva una sola marca.
 */
export function recordMarks(
  entry: WorkoutExerciseDetail,
  bests: ExerciseBests | null,
): Map<number, RecordMetric> {
  const marks = new Map<number, RecordMetric>();
  if (!bests) return marks;
  const done = entry.sets.filter((set) => set.done);
  for (const metric of recordMetricsFor(entry.exercise)) {
    let holder: SetRow | null = null;
    let best: number | null = null;
    for (const set of done) {
      const value = metricValue(metric, set);
      if (value === null) continue;
      const better = best === null || (metric === 'pace' ? value < best : value > best);
      if (better) {
        best = value;
        holder = set;
      }
    }
    if (!holder || marks.has(holder.id)) continue;
    const onlyThis: ExerciseBests = { ...NO_BESTS, [metric]: bests[metric] };
    if (beatenMetric(holder, entry.exercise, onlyThis) === metric) marks.set(holder.id, metric);
  }
  return marks;
}

/** Si confirmar `set` con `values` lo deja como el récord marcado de la sesión (para la vibración). */
export function completesRecord(
  entry: WorkoutExerciseDetail,
  set: SetRow,
  values: SetValues,
  bests: ExerciseBests | null,
): boolean {
  if (!bests) return false;
  const completed: SetRow = {
    ...set,
    weightKg: values.weightKg ?? null,
    reps: values.reps ?? null,
    bandReps: values.bandReps ?? null,
    durationS: values.durationS ?? null,
    distanceKm: values.distanceKm ?? null,
    done: true,
  };
  const after = { ...entry, sets: entry.sets.map((other) => (other.id === set.id ? completed : other)) };
  return recordMarks(after, bests).has(set.id) && !recordMarks(entry, bests).has(set.id);
}

// ---------------------------------------------------------------------------
// Vista de la sesión: título, avance, qué ejercicio va abierto y el editor

/** Título de la barra de arriba: el de la sesión si tiene; si no, "Today" o la fecha. */
export function sessionTitle(workout: Pick<Workout, 'title' | 'date'>, today: string): string {
  const title = workout.title?.trim();
  if (title) return title;
  return workout.date === today ? 'Today' : formatDayShort(workout.date);
}

export interface SetProgress {
  done: number;
  total: number;
}

/** Series hechas sobre el total de la sesión, para la línea de avance de arriba. */
export function workoutProgress(workout: WorkoutDetail): SetProgress {
  let done = 0;
  let total = 0;
  for (const entry of workout.exercises) {
    total += entry.sets.length;
    done += entry.sets.filter((set) => set.done).length;
  }
  return { done, total };
}

/**
 * En qué va un ejercicio: sin series, sin empezar, a medias o terminado (todas hechas). Decide cómo
 * se ve cerrado y qué hace un toque en su nombre.
 */
export type ExerciseStatus = 'empty' | 'pending' | 'partial' | 'done';

export function exerciseStatus(entry: WorkoutExerciseDetail): ExerciseStatus {
  const total = entry.sets.length;
  if (total === 0) return 'empty';
  const done = entry.sets.filter((set) => set.done).length;
  if (done === total) return 'done';
  return done === 0 ? 'pending' : 'partial';
}

function holdsSet(entry: WorkoutExerciseDetail, setId: number | null): boolean {
  return setId !== null && entry.sets.some((set) => set.id === setId);
}

/**
 * Si el ejercicio muestra sus series o queda en una línea. Abierto si tiene el editor, si el usuario
 * lo abrió a mano o si no tiene series (para que se vea "+ Set"). El resto se cierra: así la pantalla
 * muestra el ejercicio en curso y no cuatro pantallas de scroll.
 */
export function isExerciseOpen(
  entry: WorkoutExerciseDetail,
  focusedSetId: number | null,
  openedByHand: boolean,
): boolean {
  return openedByHand || entry.sets.length === 0 || holdsSet(entry, focusedSetId);
}

/** Qué hace un toque en el nombre de un ejercicio. */
export type HeaderAction =
  /** Nada: tiene el editor (cerrarlo lo escondería) o no tiene series. */
  | { type: 'none' }
  /** Abrir o cerrar a mano, sin mover el editor: un ejercicio terminado, para revisarlo. */
  | { type: 'toggle' }
  /** Llevar el editor a su primera serie pendiente, lo mismo que tocar esa fila; eso lo abre. */
  | { type: 'focus'; set: SetRow };

export function headerAction(
  entry: WorkoutExerciseDetail,
  focusedSetId: number | null,
  openedByHand: boolean,
): HeaderAction {
  if (entry.sets.length === 0 || holdsSet(entry, focusedSetId)) return { type: 'none' };
  // Abierto a mano: el toque lo vuelve a cerrar, aunque le queden series pendientes.
  if (openedByHand) return { type: 'toggle' };
  const first = entry.sets.find((set) => !set.done);
  return first ? { type: 'focus', set: first } : { type: 'toggle' };
}

/**
 * La línea bajo el nombre de un ejercicio cerrado. Terminado: el resumen de lo hecho, en el formato
 * acordado ("3 sets · 10, 10, 10 reps · 10 kg"). A medias: cuántas lleva ("1 of 3 sets done"). Sin
 * empezar: cuántas tiene ("3 sets").
 */
export function collapsedCaption(entry: WorkoutExerciseDetail): string {
  const total = entry.sets.length;
  if (total === 0) return '';
  const done = entry.sets.filter((set) => set.done);
  if (done.length === total) return summarizeSets(done, entry.exercise);
  if (done.length === 0) return plural(total, 'set', 'sets');
  return `${done.length} of ${total} sets done`;
}

/** El descanso del ejercicio, como se lee en su encabezado: "Rest 2:30" o "No rest". */
export function restText(seconds: number): string {
  return seconds > 0 ? `Rest ${formatClock(seconds)}` : 'No rest';
}

/** Un contador del editor de la serie. */
export type EditorField =
  | 'weight'
  | 'reps'
  | 'band'
  /** Peso agregado (peso del cuerpo): el botón "Added weight" o, abierto, su contador. */
  | 'added'
  | 'duration'
  | 'distance'
  | 'minutes'
  | 'seconds';

/**
 * Los contadores del editor, en filas de a dos (lado a lado en el teléfono). Una fila de uno ocupa
 * todo el ancho. Cardio lleva la distancia sola y debajo minutos y segundos, que se leen juntos.
 */
export function editorRows(
  exercise: Pick<Exercise, 'kind' | 'usesWeight' | 'usesBand'>,
): EditorField[][] {
  if (exercise.kind === 'cardio') return [['distance'], ['minutes', 'seconds']];
  const fields: EditorField[] = [];
  if (exercise.kind === 'timed') {
    fields.push('duration');
  } else {
    if (exercise.usesWeight) fields.push('weight');
    fields.push('reps');
    if (exercise.usesBand) fields.push('band');
  }
  if (allowsAddedWeight(exercise)) fields.push('added');
  const rows: EditorField[][] = [];
  for (let index = 0; index < fields.length; index += 2) rows.push(fields.slice(index, index + 2));
  return rows;
}
