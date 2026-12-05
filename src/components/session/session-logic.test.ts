import { describe, expect, it } from 'vitest';

import type { ExerciseBests } from '@/db/records';
import type { Exercise, SetRow, WorkoutDetail, WorkoutExerciseDetail } from '@/db/types';

import {
  allowsAddedWeight,
  canComplete,
  collapsedCaption,
  completesRecord,
  editorRows,
  exerciseStatus,
  focusAfterRemoving,
  headerAction,
  INITIAL_FOCUS,
  isExerciseOpen,
  nextPlanned,
  plannedSets,
  plannedUpdatesOnConfirm,
  recordMarks,
  resolveFocus,
  restText,
  revealOffset,
  sessionTitle,
  setKey,
  setsToRetarget,
  toHalfReps,
  valuesToSave,
  workoutProgress,
} from './session-logic';

let nextId = 1;

function makeSet(values: Partial<SetRow> = {}): SetRow {
  const id = nextId++;
  return {
    id,
    workoutExerciseId: 0,
    position: id,
    weightKg: null,
    reps: null,
    bandReps: null,
    durationS: null,
    distanceKm: null,
    done: false,
    doneAt: null,
    ...values,
  };
}

function makeEntry(exercise: Partial<Exercise>, sets: SetRow[]): WorkoutExerciseDetail {
  const id = nextId++;
  return {
    id,
    workoutId: 1,
    exerciseId: id,
    position: id,
    label: null,
    difficulty: null,
    exercise: {
      id,
      name: `Ejercicio ${id}`,
      kind: 'strength',
      category: 'fuerza',
      usesWeight: true,
      usesBand: false,
      restSeconds: 150,
      ...exercise,
    },
    sets,
  };
}

function makeWorkout(exercises: WorkoutExerciseDetail[]): WorkoutDetail {
  return {
    id: 1,
    date: '2026-11-29',
    title: null,
    note: null,
    startedAt: null,
    finishedAt: null,
    source: 'app',
    exercises,
  };
}

describe('nextPlanned', () => {
  it('sigue con la serie siguiente del mismo ejercicio', () => {
    const sets = [makeSet({ done: true }), makeSet(), makeSet()];
    const other = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([makeEntry({}, sets), other]);
    expect(nextPlanned(workout, sets[1])?.set.id).toBe(sets[2].id);
  });

  it('vuelve a una serie anterior del mismo ejercicio antes de cambiar de ejercicio', () => {
    const sets = [makeSet(), makeSet({ done: true }), makeSet()];
    const below = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([makeEntry({}, sets), below]);
    // Se confirma la última: queda pendiente la primera del mismo ejercicio.
    expect(nextPlanned(workout, sets[2])?.set.id).toBe(sets[0].id);
  });

  it('al terminar un ejercicio pasa al de más abajo y, si no hay, al de arriba', () => {
    const above = makeEntry({}, [makeSet()]);
    const middleSets = [makeSet()];
    const below = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([above, makeEntry({}, middleSets), below]);
    expect(nextPlanned(workout, middleSets[0])?.set.id).toBe(below.sets[0].id);

    below.sets[0].done = true;
    expect(nextPlanned(workout, middleSets[0])?.set.id).toBe(above.sets[0].id);
  });

  it('devuelve null cuando no queda nada pendiente', () => {
    const only = makeSet();
    const workout = makeWorkout([makeEntry({}, [makeSet({ done: true }), only])]);
    expect(nextPlanned(workout, only)).toBeNull();
    expect(plannedSets(workout).map((ref) => ref.set.id)).toEqual([only.id]);
  });
});

describe('setsToRetarget', () => {
  it('lleva el peso nuevo a las series pendientes que tenían el peso anterior', () => {
    const sets = [makeSet({ weightKg: 10 }), makeSet({ weightKg: 10 }), makeSet({ weightKg: 10 })];
    const entry = makeEntry({}, sets);
    expect(setsToRetarget(entry, sets[0], { weightKg: 11.5, reps: 10 }).map((s) => s.id)).toEqual([
      sets[1].id,
      sets[2].id,
    ]);
  });

  it('respeta las series que venían planificadas con otro peso y las ya hechas', () => {
    // Como en "8kg x10 x1. 9kg x10 x2": subir la primera no debe pisar las de 9 kg.
    const sets = [
      makeSet({ weightKg: 8 }),
      makeSet({ weightKg: 9 }),
      makeSet({ weightKg: 8, done: true }),
    ];
    const entry = makeEntry({}, sets);
    expect(setsToRetarget(entry, sets[0], { weightKg: 8.5, reps: 10 })).toEqual([]);
  });

  it('no hace nada si el peso no cambió o el ejercicio no usa peso', () => {
    const sets = [makeSet({ weightKg: 10 }), makeSet({ weightKg: 10 })];
    expect(setsToRetarget(makeEntry({}, sets), sets[0], { weightKg: 10, reps: 12 })).toEqual([]);

    const bodyweight = [makeSet({ reps: 10 }), makeSet({ reps: 10 })];
    const entry = makeEntry({ usesWeight: false }, bodyweight);
    expect(setsToRetarget(entry, bodyweight[0], { weightKg: 5, reps: 10 })).toEqual([]);
  });

  it('en el peso del cuerpo arrastra el cambio de un peso agregado que venía planificado', () => {
    // La última vez: pull ups con +10 kg. Hoy la primera sale con +12.5.
    const sets = [
      makeSet({ weightKg: 10, reps: 8 }),
      makeSet({ weightKg: 10, reps: 8 }),
      makeSet({ reps: 10 }),
    ];
    const entry = makeEntry({ usesWeight: false }, sets);
    expect(setsToRetarget(entry, sets[0], { weightKg: 12.5, reps: 8 }).map((s) => s.id)).toEqual([
      sets[1].id,
    ]);
    // Quitarle el peso a una serie no se lo quita a las demás.
    expect(setsToRetarget(entry, sets[0], { weightKg: null, reps: 8 })).toEqual([]);

    const hang = [makeSet({ weightKg: 5, durationS: 30 }), makeSet({ weightKg: 5, durationS: 30 })];
    const timed = makeEntry({ kind: 'timed', usesWeight: false }, hang);
    expect(setsToRetarget(timed, hang[0], { weightKg: 7.5, durationS: 30 }).map((s) => s.id)).toEqual([
      hang[1].id,
    ]);
  });
});

describe('plannedUpdatesOnConfirm', () => {
  it('la siguiente serie del ejercicio parte con el peso y las reps de la recién hecha', () => {
    // La última vez: 10 kg x 10, 10, 8. Hoy la primera sale con 12 kg x 9.
    const sets = [
      makeSet({ weightKg: 10, reps: 10 }),
      makeSet({ weightKg: 10, reps: 10 }),
      makeSet({ weightKg: 10, reps: 8 }),
    ];
    const entry = makeEntry({}, sets);
    const workout = makeWorkout([entry]);
    expect(plannedUpdatesOnConfirm(workout, entry, sets[0], { weightKg: 12, reps: 9 })).toEqual([
      {
        setId: sets[1].id,
        values: { weightKg: 12, reps: 9, bandReps: null, durationS: null, distanceKm: null },
      },
      // La de más allá solo recibe el peso nuevo, como antes.
      { setId: sets[2].id, values: { weightKg: 12 } },
    ]);
  });

  it('copia aunque no cambie nada respecto de lo planificado', () => {
    const sets = [makeSet({ weightKg: 10, reps: 10 }), makeSet({ weightKg: 10, reps: 8 })];
    const entry = makeEntry({}, sets);
    const workout = makeWorkout([entry]);
    expect(plannedUpdatesOnConfirm(workout, entry, sets[0], { weightKg: 10, reps: 10 })).toEqual([
      {
        setId: sets[1].id,
        values: { weightKg: 10, reps: 10, bandReps: null, durationS: null, distanceKm: null },
      },
    ]);
  });

  it('en pull ups copia las reps con banda y el peso agregado, también si se quita', () => {
    const sets = [makeSet({ reps: 6, bandReps: 3 }), makeSet({ reps: 8 })];
    const entry = makeEntry({ usesWeight: false, usesBand: true }, sets);
    const workout = makeWorkout([entry]);
    expect(plannedUpdatesOnConfirm(workout, entry, sets[0], { reps: 5, bandReps: 4 })).toEqual([
      {
        setId: sets[1].id,
        values: { weightKg: null, reps: 5, bandReps: 4, durationS: null, distanceKm: null },
      },
    ]);

    const weighted = [makeSet({ weightKg: 10, reps: 8 }), makeSet({ weightKg: 10, reps: 8 })];
    const pullUps = makeEntry({ usesWeight: false }, weighted);
    expect(
      plannedUpdatesOnConfirm(makeWorkout([pullUps]), pullUps, weighted[0], {
        weightKg: null,
        reps: 8,
      }),
    ).toEqual([
      {
        setId: weighted[1].id,
        values: { weightKg: null, reps: 8, bandReps: null, durationS: null, distanceKm: null },
      },
    ]);
  });

  it('copia a la serie que abre el editor después: una anterior si la hecha era la última', () => {
    const sets = [makeSet({ reps: 10 }), makeSet({ reps: 10, done: true }), makeSet({ reps: 10 })];
    const entry = makeEntry({ usesWeight: false }, sets);
    const workout = makeWorkout([entry]);
    expect(
      plannedUpdatesOnConfirm(workout, entry, sets[2], { reps: 12 }).map((u) => u.setId),
    ).toEqual([sets[0].id]);
  });

  it('no copia nada a otro ejercicio ni al corregir una serie hecha', () => {
    const sets = [makeSet({ weightKg: 10, reps: 10 })];
    const entry = makeEntry({}, sets);
    const other = makeEntry({}, [makeSet({ weightKg: 20, reps: 5 })]);
    const workout = makeWorkout([entry, other]);
    expect(plannedUpdatesOnConfirm(workout, entry, sets[0], { weightKg: 12, reps: 10 })).toEqual([]);

    const corrected = [makeSet({ weightKg: 10, reps: 10, done: true }), makeSet({ weightKg: 10, reps: 8 })];
    const correcting = makeEntry({}, corrected);
    // Al corregir solo se arrastra el peso, como antes; las reps de la planificada se quedan.
    expect(
      plannedUpdatesOnConfirm(makeWorkout([correcting]), correcting, corrected[0], {
        weightKg: 12,
        reps: 6,
      }),
    ).toEqual([{ setId: corrected[1].id, values: { weightKg: 12 } }]);
  });
});

describe('peso agregado y medias repeticiones', () => {
  it('se ofrece peso agregado en fuerza y tiempo con el peso del cuerpo', () => {
    expect(allowsAddedWeight({ kind: 'strength', usesWeight: false })).toBe(true);
    expect(allowsAddedWeight({ kind: 'timed', usesWeight: false })).toBe(true);
    expect(allowsAddedWeight({ kind: 'strength', usesWeight: true })).toBe(false);
    expect(allowsAddedWeight({ kind: 'cardio', usesWeight: false })).toBe(false);
  });

  it('un peso agregado vacío o de 0 kg se guarda como sin peso', () => {
    const pullUps = { kind: 'strength', usesWeight: false } as const;
    expect(valuesToSave(pullUps, { weightKg: 0, reps: 8 })).toEqual({ weightKg: null, reps: 8 });
    expect(valuesToSave(pullUps, { reps: 8 })).toEqual({ weightKg: null, reps: 8 });
    expect(valuesToSave(pullUps, { weightKg: 10, reps: 10.5 })).toEqual({ weightKg: 10, reps: 10.5 });
    // Con mancuernas no se toca nada.
    const biceps = { kind: 'strength', usesWeight: true } as const;
    expect(valuesToSave(biceps, { weightKg: 0, reps: 8 })).toEqual({ weightKg: 0, reps: 8 });
    const run = { kind: 'cardio', usesWeight: false } as const;
    expect(valuesToSave(run, { distanceKm: 5 })).toEqual({ distanceKm: 5 });
  });

  it('el peso nunca es obligatorio para dar la serie por hecha', () => {
    expect(canComplete('strength', valuesToSave({ kind: 'strength', usesWeight: false }, { reps: 8 }))).toBe(true);
    expect(canComplete('timed', valuesToSave({ kind: 'timed', usesWeight: false }, { durationS: 30 }))).toBe(true);
  });

  it('las reps escritas a mano quedan enteras o con media', () => {
    expect(toHalfReps(10.5)).toBe(10.5);
    expect(toHalfReps(10)).toBe(10);
    expect(toHalfReps(10.3)).toBe(10.5);
    expect(toHalfReps(10.2)).toBe(10);
    expect(toHalfReps(10.8)).toBe(11);
  });

  it('una serie de 10.5 reps se marca como récord de reps y el peso agregado no cuenta', () => {
    const sets = [
      makeSet({ weightKg: 20, reps: 6, done: true }),
      makeSet({ reps: 10.5, done: true }),
      makeSet({ weightKg: 10, reps: 10, done: true }),
    ];
    const entry = makeEntry({ usesWeight: false }, sets);
    const marks = recordMarks(entry, bests({ reps: 10, weight: 5 }));
    expect([...marks]).toEqual([[sets[1].id, 'reps']]);
  });
});

describe('canComplete y setKey', () => {
  it('exige el dato principal según el tipo de ejercicio', () => {
    expect(canComplete('strength', { weightKg: 10 })).toBe(false);
    expect(canComplete('strength', { reps: 10 })).toBe(true);
    expect(canComplete('strength', { reps: 0, bandReps: 6 })).toBe(true);
    expect(canComplete('timed', { durationS: 0 })).toBe(false);
    expect(canComplete('timed', { durationS: 45 })).toBe(true);
    expect(canComplete('cardio', {})).toBe(false);
    expect(canComplete('cardio', { distanceKm: 5 })).toBe(true);
    expect(canComplete('cardio', { durationS: 1800 })).toBe(true);
  });

  it('la clave cambia cuando cambian los valores planificados', () => {
    const set = makeSet({ weightKg: 10, reps: 10 });
    expect(setKey({ ...set, weightKg: 11.5 })).not.toBe(setKey(set));
    expect(setKey({ ...set })).toBe(setKey(set));
  });
});

describe('resolveFocus', () => {
  it('sin pedido, abre la primera serie planificada', () => {
    const sets = [makeSet({ done: true }), makeSet(), makeSet()];
    const workout = makeWorkout([makeEntry({}, sets)]);
    expect(resolveFocus(workout, INITIAL_FOCUS, 0)).toEqual({ set: sets[1], pending: false });
  });

  it('mientras los datos no traen la serie recién creada, mantiene el editor anterior ocupado', () => {
    // "+ Serie": la nueva (id 999) todavía no está en lo que se muestra.
    const sets = [makeSet(), makeSet()];
    const other = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([other, makeEntry({}, sets)]);
    const request = { setId: 999, minVersion: 5, holdId: sets[1].id, returnTo: null };
    expect(resolveFocus(workout, request, 4)).toEqual({ set: sets[1], pending: true });

    const created = makeSet({ id: 999 });
    const updated = makeWorkout([other, makeEntry({}, [...sets, created])]);
    expect(resolveFocus(updated, request, 5)).toEqual({ set: created, pending: false });
  });

  it('no abre la siguiente con el peso viejo mientras llega el arrastre de peso', () => {
    const current = makeSet({ weightKg: 10 });
    const next = makeSet({ weightKg: 10 });
    const workout = makeWorkout([makeEntry({}, [current, next])]);
    const request = { setId: next.id, minVersion: 3, holdId: current.id, returnTo: null };
    // Datos viejos: se sigue viendo el editor de la serie que se confirmó.
    expect(resolveFocus(workout, request, 2).set?.id).toBe(current.id);
    expect(resolveFocus(workout, request, 2).pending).toBe(true);
  });

  it('con los datos al día y la serie ya borrada, pasa a la primera planificada', () => {
    const sets = [makeSet({ done: true }), makeSet()];
    const workout = makeWorkout([makeEntry({}, sets)]);
    const request = { setId: 12345, minVersion: 2, holdId: null, returnTo: null };
    expect(resolveFocus(workout, request, 2)).toEqual({ set: sets[1], pending: false });
    expect(resolveFocus(workout, request, 7)).toEqual({ set: sets[1], pending: false });
  });

  it('una serie hecha reabierta se edita sin dejar de estar hecha', () => {
    const sets = [makeSet({ done: true }), makeSet()];
    const workout = makeWorkout([makeEntry({}, sets)]);
    const request = { setId: sets[0].id, minVersion: -1, holdId: null, returnTo: sets[1].id };
    expect(resolveFocus(workout, request, 0)).toEqual({ set: sets[0], pending: false });
  });

  it('sin nada planificado no hay editor', () => {
    const workout = makeWorkout([makeEntry({}, [makeSet({ done: true })])]);
    expect(resolveFocus(workout, INITIAL_FOCUS, 0)).toEqual({ set: null, pending: false });
  });
});

describe('revealOffset', () => {
  it('no se mueve si el editor ya se ve entero', () => {
    expect(revealOffset({ top: 100, bottom: 400 }, 50, 500, 16)).toBeNull();
  });

  it('baja lo justo para que "Hecho" quede sobre el temporizador', () => {
    // Ventana de 500 que empieza en 0; el editor termina en 700.
    expect(revealOffset({ top: 400, bottom: 700 }, 0, 500, 16)).toBe(216);
  });

  it('sube si el editor quedó arriba de la vista', () => {
    expect(revealOffset({ top: 100, bottom: 400 }, 300, 500, 16)).toBe(84);
    expect(revealOffset({ top: 8, bottom: 300 }, 200, 500, 16)).toBe(0);
  });

  it('si el editor no cabe, prioriza su final', () => {
    expect(revealOffset({ top: 0, bottom: 700 }, 0, 400, 16)).toBe(316);
  });
});

function bests(values: Partial<ExerciseBests>): ExerciseBests {
  return { weight: null, reps: null, duration: null, distance: null, pace: null, ...values };
}

describe('recordMarks', () => {
  it('marca solo la primera serie que alcanza el mejor peso de la sesión', () => {
    const sets = [
      makeSet({ weightKg: 52.5, reps: 8, done: true }),
      makeSet({ weightKg: 52.5, reps: 8, done: true }),
      makeSet({ weightKg: 55, reps: 5, done: true }),
      makeSet({ weightKg: 55, reps: 5, done: true }),
      makeSet({ weightKg: 60 }),
    ];
    const entry = makeEntry({}, sets);
    // La planificada de 60 kg no cuenta; la marca va a la primera de 55.
    expect([...recordMarks(entry, bests({ weight: 50 }))]).toEqual([[sets[2].id, 'weight']]);
  });

  it('sin superar el mejor anterior, o sin mejor anterior, no hay marca', () => {
    const sets = [makeSet({ weightKg: 50, reps: 8, done: true })];
    expect(recordMarks(makeEntry({}, sets), bests({ weight: 50 })).size).toBe(0);
    expect(recordMarks(makeEntry({}, sets), bests({})).size).toBe(0);
    expect(recordMarks(makeEntry({}, sets), null).size).toBe(0);
  });

  it('en peso corporal cuentan las reps', () => {
    const sets = [makeSet({ reps: 10, done: true }), makeSet({ reps: 12, done: true })];
    const entry = makeEntry({ usesWeight: false }, sets);
    expect([...recordMarks(entry, bests({ reps: 11 }))]).toEqual([[sets[1].id, 'reps']]);
  });

  it('en cardio la distancia y el ritmo se marcan por separado', () => {
    const sets = [
      makeSet({ distanceKm: 10, durationS: 3600, done: true }),
      makeSet({ distanceKm: 5, durationS: 1500, done: true }),
    ];
    const entry = makeEntry({ kind: 'cardio', usesWeight: false }, sets);
    const marks = recordMarks(entry, bests({ distance: 8, pace: 330 }));
    expect(marks.get(sets[0].id)).toBe('distance');
    expect(marks.get(sets[1].id)).toBe('pace');
  });
});

describe('completesRecord', () => {
  it('avisa cuando la serie confirmada pasa a ser el récord de la sesión', () => {
    const sets = [makeSet({ weightKg: 52.5, reps: 8, done: true }), makeSet({ weightKg: 52.5, reps: 8 })];
    const entry = makeEntry({}, sets);
    const previous = bests({ weight: 50 });
    // Igualar el récord que ya hizo hoy no es un récord nuevo; superarlo sí.
    expect(completesRecord(entry, sets[1], { weightKg: 52.5, reps: 8 }, previous)).toBe(false);
    expect(completesRecord(entry, sets[1], { weightKg: 55, reps: 6 }, previous)).toBe(true);
  });

  it('la primera serie que supera el mejor anterior es récord', () => {
    const sets = [makeSet({ weightKg: 50, reps: 8 })];
    const entry = makeEntry({}, sets);
    expect(completesRecord(entry, sets[0], { weightKg: 52.5, reps: 8 }, bests({ weight: 50 }))).toBe(true);
    expect(completesRecord(entry, sets[0], { weightKg: 50, reps: 8 }, bests({ weight: 50 }))).toBe(false);
    expect(completesRecord(entry, sets[0], { weightKg: 60, reps: 8 }, null)).toBe(false);
  });
});

describe('sessionTitle y restText', () => {
  it('usa el título de la sesión; si no tiene, "Today" o la fecha', () => {
    expect(sessionTitle({ title: 'Gym - legs', date: '2026-11-29' }, '2026-11-29')).toBe('Gym - legs');
    expect(sessionTitle({ title: null, date: '2026-12-04' }, '2026-12-04')).toBe('Today');
    expect(sessionTitle({ title: '  ', date: '2026-11-29' }, '2026-12-04')).toBe('Sun 29 Nov');
  });

  it('el descanso se lee como reloj, o "No rest" en 0', () => {
    expect(restText(150)).toBe('Rest 2:30');
    expect(restText(0)).toBe('No rest');
  });
});

describe('workoutProgress', () => {
  it('cuenta las series hechas sobre todas las de la sesión', () => {
    const workout = makeWorkout([
      makeEntry({}, [makeSet({ done: true }), makeSet()]),
      makeEntry({}, []),
      makeEntry({}, [makeSet({ done: true }), makeSet({ done: true }), makeSet()]),
    ]);
    expect(workoutProgress(workout)).toEqual({ done: 3, total: 5 });
    expect(workoutProgress(makeWorkout([makeEntry({}, [])]))).toEqual({ done: 0, total: 0 });
  });
});

describe('ejercicios abiertos y cerrados', () => {
  const done = () => makeEntry({}, [makeSet({ done: true }), makeSet({ done: true })]);
  const partial = () => makeEntry({}, [makeSet({ done: true }), makeSet(), makeSet()]);
  const pending = () => makeEntry({}, [makeSet(), makeSet()]);

  it('distingue sin series, sin empezar, a medias y terminado', () => {
    expect(exerciseStatus(makeEntry({}, []))).toBe('empty');
    expect(exerciseStatus(pending())).toBe('pending');
    expect(exerciseStatus(partial())).toBe('partial');
    expect(exerciseStatus(done())).toBe('done');
  });

  it('se abre el que tiene el editor, el abierto a mano y el que no tiene series', () => {
    const entry = partial();
    expect(isExerciseOpen(entry, entry.sets[1].id, false)).toBe(true);
    expect(isExerciseOpen(entry, null, false)).toBe(false);
    expect(isExerciseOpen(entry, 9999, false)).toBe(false);
    expect(isExerciseOpen(entry, null, true)).toBe(true);
    expect(isExerciseOpen(makeEntry({}, []), null, false)).toBe(true);
  });

  it('tocar uno pendiente o a medias lleva el editor a su primera serie sin hacer', () => {
    const half = partial();
    expect(headerAction(half, null, false)).toEqual({ type: 'focus', set: half.sets[1] });
    const fresh = pending();
    expect(headerAction(fresh, 9999, false)).toEqual({ type: 'focus', set: fresh.sets[0] });
  });

  it('tocar uno terminado lo abre o cierra a mano', () => {
    expect(headerAction(done(), null, false)).toEqual({ type: 'toggle' });
    expect(headerAction(done(), null, true)).toEqual({ type: 'toggle' });
    // Abierto a mano y con una serie pendiente (agregada con "+ Set"): el toque lo cierra.
    expect(headerAction(partial(), null, true)).toEqual({ type: 'toggle' });
  });

  it('el que tiene el editor, o no tiene series, no se cierra', () => {
    const entry = partial();
    expect(headerAction(entry, entry.sets[2].id, true)).toEqual({ type: 'none' });
    // Corrigiendo una serie hecha, el editor también está en este ejercicio.
    expect(headerAction(entry, entry.sets[0].id, false)).toEqual({ type: 'none' });
    expect(headerAction(makeEntry({}, []), null, true)).toEqual({ type: 'none' });
  });

  it('cerrado muestra el resumen de lo hecho, cuántas lleva o cuántas tiene', () => {
    const curl = makeEntry({ usesWeight: true }, [
      makeSet({ weightKg: 10, reps: 10, done: true }),
      makeSet({ weightKg: 10, reps: 10, done: true }),
      makeSet({ weightKg: 10, reps: 10, done: true }),
    ]);
    expect(collapsedCaption(curl)).toBe('3 sets · 10, 10, 10 reps · 10 kg');
    expect(collapsedCaption(partial())).toBe('1 of 3 sets done');
    expect(collapsedCaption(pending())).toBe('2 sets');
    expect(collapsedCaption(makeEntry({}, [makeSet()]))).toBe('1 set');
    expect(collapsedCaption(makeEntry({}, []))).toBe('');
  });
});

describe('editorRows', () => {
  it('fuerza: peso y reps lado a lado; la banda va debajo', () => {
    expect(editorRows({ kind: 'strength', usesWeight: true, usesBand: false })).toEqual([
      ['weight', 'reps'],
    ]);
    expect(editorRows({ kind: 'strength', usesWeight: true, usesBand: true })).toEqual([
      ['weight', 'reps'],
      ['band'],
    ]);
  });

  it('peso del cuerpo: el peso agregado es una celda más', () => {
    expect(editorRows({ kind: 'strength', usesWeight: false, usesBand: true })).toEqual([
      ['reps', 'band'],
      ['added'],
    ]);
    expect(editorRows({ kind: 'strength', usesWeight: false, usesBand: false })).toEqual([
      ['reps', 'added'],
    ]);
    expect(editorRows({ kind: 'timed', usesWeight: false, usesBand: false })).toEqual([
      ['duration', 'added'],
    ]);
  });

  it('cardio: la distancia sola y debajo minutos y segundos', () => {
    expect(editorRows({ kind: 'cardio', usesWeight: false, usesBand: false })).toEqual([
      ['distance'],
      ['minutes', 'seconds'],
    ]);
  });
});

describe('focusAfterRemoving', () => {
  it('quitando la serie del editor pasa a la siguiente pendiente', () => {
    const sets = [makeSet({ done: true }), makeSet(), makeSet()];
    const workout = makeWorkout([makeEntry({}, sets)]);
    expect(focusAfterRemoving(workout, sets[1], sets[1].id, null)).toEqual({
      setId: sets[2].id,
      returnTo: null,
    });
  });

  it('quitando una hecha que se corregía vuelve a la que estaba en curso', () => {
    const sets = [makeSet({ done: true }), makeSet(), makeSet()];
    const workout = makeWorkout([makeEntry({}, sets)]);
    expect(focusAfterRemoving(workout, sets[0], sets[0].id, sets[1].id)).toEqual({
      setId: sets[1].id,
      returnTo: null,
    });
  });

  it('quitando otra fila el editor se queda donde está', () => {
    const sets = [makeSet({ done: true }), makeSet(), makeSet()];
    const other = makeEntry({}, [makeSet()]);
    const workout = makeWorkout([makeEntry({}, sets), other]);
    expect(focusAfterRemoving(workout, sets[0], sets[1].id, null)).toEqual({
      setId: sets[1].id,
      returnTo: null,
    });
    expect(focusAfterRemoving(workout, other.sets[0], sets[1].id, null)).toEqual({
      setId: sets[1].id,
      returnTo: null,
    });
    // Corrigiendo la primera: se sigue volviendo a la segunda después.
    expect(focusAfterRemoving(workout, sets[2], sets[0].id, sets[1].id)).toEqual({
      setId: sets[0].id,
      returnTo: sets[1].id,
    });
  });

  it('si se quita la serie a la que se volvía, se vuelve a la que le sigue', () => {
    const sets = [makeSet({ done: true }), makeSet(), makeSet()];
    const workout = makeWorkout([makeEntry({}, sets)]);
    expect(focusAfterRemoving(workout, sets[1], sets[0].id, sets[1].id)).toEqual({
      setId: sets[0].id,
      returnTo: sets[2].id,
    });
  });
});
